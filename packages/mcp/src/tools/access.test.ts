import type { Payload } from "payload";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { McpToolContext } from "../payload-context";
import { connectInMemory } from "../in-memory";
import { buildMcpServer, READ_ONLY_REFUSAL } from "../server";

/**
 * Tool annotations and the `mcp:read` scope: every tool the kit registers
 * declares `readOnlyHint` (and, for writes, `destructiveHint`), and a
 * read-only token can only run the read tools — enforced by the server, not
 * left to the client.
 */

function fakePayload() {
  return {
    collections: {
      posts: { config: { fields: [{ name: "title", type: "text" }] } },
    } as Record<string, unknown>,
    find: vi.fn(() =>
      Promise.resolve({
        docs: [{ id: "1", title: "Hello" }],
        totalDocs: 1,
        page: 1,
        totalPages: 1,
      }),
    ),
    findByID: vi.fn(() => Promise.resolve({ id: "1", title: "Hello" })),
    create: vi.fn((args: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "new", ...args.data }),
    ),
    update: vi.fn((args: { id: string }) => Promise.resolve({ id: args.id })),
    delete: vi.fn((args: { id: string }) => Promise.resolve({ id: args.id })),
  };
}

/** A context with every optional host tool injected, so all are listed. */
function fullContext(
  fake: ReturnType<typeof fakePayload>,
  extra: Partial<McpToolContext> = {},
): McpToolContext {
  return {
    payload: fake as unknown as Payload,
    user: { id: "u1", collection: "users", roles: ["editor"] },
    origin: "https://app.test",
    generateMedia: () => Promise.reject(new Error("not called")),
    kitUpdates: () => Promise.reject(new Error("not called")),
    ...extra,
  };
}

async function connect(ctx: McpToolContext): Promise<Client> {
  const server = buildMcpServer(ctx);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientTransport);
  return client;
}

const textOf = (res: unknown) =>
  ((res as { content?: { text?: string }[] }).content ?? [])
    .map((c) => c.text ?? "")
    .join("\n");

describe("tool annotations", () => {
  it("every kit tool declares readOnlyHint, and every write destructiveHint", async () => {
    const client = await connect(fullContext(fakePayload()));
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(10);
    const missing = tools
      .filter(
        (t) =>
          typeof t.annotations?.readOnlyHint !== "boolean" ||
          (t.annotations.readOnlyHint === false &&
            typeof t.annotations.destructiveHint !== "boolean"),
      )
      .map((t) => t.name);
    // A new tool must say whether it changes data (and, if so, whether it
    // deletes or overwrites): `mcp:read` tokens rely on it.
    expect(missing).toEqual([]);
  });

  it("marks deletes and overwrites as destructive", async () => {
    const client = await connect(fullContext(fakePayload()));
    const { tools } = await client.listTools();
    const hint = (name: string) =>
      tools.find((t) => t.name === name)?.annotations?.destructiveHint;
    expect(hint("delete_content")).toBe(true);
    expect(hint("update_content")).toBe(true);
    expect(hint("notify_cancel")).toBe(true);
    expect(hint("create_content")).toBe(false);
    expect(hint("notify_schedule")).toBe(false);
  });
});

describe("read-only token (mcp:read)", () => {
  it("lists and reads but refuses create_content", async () => {
    const fake = fakePayload();
    const client = await connect(fullContext(fake, { access: "read" }));

    const list: unknown = await client.callTool({
      name: "list_collections",
      arguments: {},
    });
    expect((list as { isError?: boolean }).isError).toBeFalsy();
    const read: unknown = await client.callTool({
      name: "read_content",
      arguments: { collection: "posts", id: "1" },
    });
    expect((read as { isError?: boolean }).isError).toBeFalsy();

    const create: unknown = await client.callTool({
      name: "create_content",
      arguments: { collection: "posts", data: { title: "x" } },
    });
    expect((create as { isError?: boolean }).isError).toBe(true);
    expect(textOf(create)).toBe(READ_ONLY_REFUSAL);
    expect(fake.create).not.toHaveBeenCalled();
  });

  it("refuses every tool that isn't annotated read-only", async () => {
    const fake = fakePayload();
    const client = await connect(fullContext(fake, { access: "read" }));
    const { tools } = await client.listTools();
    for (const t of tools.filter((t) => t.annotations?.readOnlyHint !== true)) {
      // Arguments may fail the tool's schema first; either way it errors
      // and nothing runs.
      const res: unknown = await client
        .callTool({ name: t.name, arguments: {} })
        .catch((err: unknown) => ({ isError: true, thrown: err }));
      expect((res as { isError?: boolean }).isError, t.name).toBe(true);
    }
    expect(fake.create).not.toHaveBeenCalled();
    expect(fake.update).not.toHaveBeenCalled();
    expect(fake.delete).not.toHaveBeenCalled();
  });

  it("treats a module tool without annotations as a write", async () => {
    const write = vi.fn(() => Promise.resolve({ ok: true }));
    const read = vi.fn(() => Promise.resolve({ ok: true }));
    const session = await connectInMemory(
      fullContext(fakePayload(), {
        access: "read",
        extraTools: [
          {
            name: "demo_change",
            title: "Change",
            description: "Declares nothing.",
            inputSchema: {},
            run: write,
          },
          {
            name: "demo_look",
            title: "Look",
            description: "Reads.",
            inputSchema: { q: z.string().optional() },
            readOnly: true,
            run: read,
          },
        ],
      }),
    );
    expect((await session.call("demo_change", {})).text).toBe(
      READ_ONLY_REFUSAL,
    );
    expect(write).not.toHaveBeenCalled();
    expect((await session.call("demo_look", {})).isError).toBe(false);
    expect(read).toHaveBeenCalled();
    expect(session.instructions).toContain("read only");
    await session.close();
  });

  it("runs writes on a read-and-change token", async () => {
    const fake = fakePayload();
    const client = await connect(fullContext(fake, { access: "write" }));
    const res: unknown = await client.callTool({
      name: "create_content",
      arguments: { collection: "posts", data: { title: "x" } },
    });
    expect(textOf(res)).not.toBe(READ_ONLY_REFUSAL);
    expect(fake.create).toHaveBeenCalled();
  });
});
