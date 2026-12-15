import type { Payload } from "payload";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { McpToolContext } from "../payload-context";
import type { KitUpdatesReport } from "./updates";
import { connectInMemory } from "../in-memory";
import { buildMcpServer } from "../server";

/**
 * Drives the real MCP tool layer through the SDK's in-memory client against a
 * FAKE Payload — validates tool registration, the SDK wiring, and that calls
 * pass `overrideAccess: false` + `user` to Payload (access enforced).
 */

/** Defensive readers — callTool's result type is broad, so narrow from unknown. */
function textOf(res: unknown): string {
  const content = (res as { content?: unknown }).content;
  if (!Array.isArray(content)) return "";
  const first: unknown = content[0];
  if (first && typeof first === "object" && "text" in first) {
    const t = (first as { text?: unknown }).text;
    return typeof t === "string" ? t : "";
  }
  return "";
}

function isError(res: unknown): boolean {
  return Boolean((res as { isError?: unknown }).isError);
}

function makeFakePayload() {
  return {
    // Minimal collection config so write-verification can flatten fields.
    collections: {
      posts: {
        config: {
          fields: [
            { name: "title", type: "text" },
            { name: "slug", type: "text" },
            { name: "planMd", type: "json", admin: { readOnly: true } },
          ],
        },
      },
    } as Record<string, unknown>,
    find: vi.fn(() =>
      Promise.resolve({
        docs: [
          {
            id: "1",
            title: "Hello world",
            slug: "hello",
            _status: "published",
          },
        ],
        totalDocs: 1,
        page: 1,
        totalPages: 1,
      }),
    ),
    findByID: vi.fn((): Promise<Record<string, unknown>> =>
      Promise.resolve({ id: "1", title: "Hello world", slug: "hello" }),
    ),
    create: vi.fn((args: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "new", ...args.data }),
    ),
    update: vi.fn((args: { id: string; data: Record<string, unknown> }) =>
      Promise.resolve({ id: args.id, ...args.data }),
    ),
    delete: vi.fn((args: { id: string }) => Promise.resolve({ id: args.id })),
  };
}

let fake: ReturnType<typeof makeFakePayload>;

async function connectClient(
  generateMedia?: McpToolContext["generateMedia"],
  extra: Partial<McpToolContext> = {},
): Promise<Client> {
  const ctx: McpToolContext = {
    payload: fake as unknown as Payload,
    user: {
      id: "u1",
      collection: "users",
      roles: ["editor"],
    },
    origin: "https://app.test",
    generateMedia,
    ...extra,
  };
  const server = buildMcpServer(ctx);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(clientTransport);
  return client;
}

beforeEach(() => {
  fake = makeFakePayload();
});

describe("mcp tool layer", () => {
  it("exposes the expected tools", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "list_collections",
        "search_content",
        "read_content",
        "create_content",
        "update_content",
        "delete_content",
        "search",
        "fetch",
        "notify_schedule",
        "notify_list",
      ]),
    );
  });

  it("search_content runs the query as the user (overrideAccess:false)", async () => {
    const client = await connectClient();
    const res: unknown = await client.callTool({
      name: "search_content",
      arguments: { collection: "posts", query: "hello" },
    });
    expect(isError(res)).toBe(false);
    // expect.objectContaining returns `any`; hold it as unknown to stay lint-clean.
    const userMatch: unknown = expect.objectContaining({ id: "u1" });
    expect(fake.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: "posts",
        overrideAccess: false,
        user: userMatch,
      }),
    );
    expect(textOf(res)).toContain("Hello world");
  });

  it("create_content rejects an unknown collection at the schema layer", async () => {
    const client = await connectClient();
    const res: unknown = await client.callTool({
      name: "create_content",
      arguments: { collection: "not_a_collection", data: {} },
    });
    // zod enum rejects the bad slug → tool error, and Payload is never called.
    expect(isError(res)).toBe(true);
    expect(fake.create).not.toHaveBeenCalled();
  });

  it("notify_schedule creates a scheduled notification", async () => {
    const client = await connectClient();
    const res: unknown = await client.callTool({
      name: "notify_schedule",
      arguments: { title: "Launch!", body: "We're live", channel: ["push"] },
    });
    expect(isError(res)).toBe(false);
    const dataMatch: unknown = expect.objectContaining({
      status: "scheduled",
      title: "Launch!",
    });
    expect(fake.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: "notifications",
        overrideAccess: false,
        data: dataMatch,
      }),
    );
  });

  it("update_content errors (no false success) when a field is silently dropped", async () => {
    const client = await connectClient();
    // Payload's write echo claims planMd was saved, but the authoritative
    // re-read (findByID) shows it stored as null — the field was stripped.
    fake.findByID.mockResolvedValueOnce({
      id: "1",
      title: "Hello world",
      slug: "hello",
      planMd: null,
    });
    const res: unknown = await client.callTool({
      name: "update_content",
      arguments: {
        collection: "posts",
        id: "1",
        data: { planMd: { overview: "should not persist" } },
      },
    });
    expect(isError(res)).toBe(true);
    const text = textOf(res);
    expect(text).toContain("planMd");
    expect(text).not.toContain('"updated": true');
    // The doc was still written (other fields), but it's flagged, not "updated:true".
    expect(fake.update).toHaveBeenCalled();
  });

  it("update_content reports success when all supplied fields persist", async () => {
    const client = await connectClient();
    fake.findByID.mockResolvedValueOnce({
      id: "1",
      title: "Renamed",
      slug: "hello",
    });
    const res: unknown = await client.callTool({
      name: "update_content",
      arguments: { collection: "posts", id: "1", data: { title: "Renamed" } },
    });
    expect(isError(res)).toBe(false);
    expect(textOf(res)).toContain('"updated": true');
  });

  it("fetch parses a collection:id and returns a document", async () => {
    const client = await connectClient();
    const res: unknown = await client.callTool({
      name: "fetch",
      arguments: { id: "posts:1" },
    });
    expect(isError(res)).toBe(false);
    const text = textOf(res);
    expect(text).toContain("posts:1");
    expect(text).toContain("https://app.test/posts/hello");
  });

  it("does NOT register generate_media when no renderer is injected", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).not.toContain("generate_media");
  });

  it("generate_media renders + stores an asset via the injected renderer", async () => {
    const generateMedia = vi.fn(
      (args: { prompt: string; format?: string; alt?: string }) =>
        Promise.resolve({
          id: 42,
          url: "/cms-api/media/file/generated.webp",
          alt: args.alt ?? args.prompt,
        }),
    );
    const client = await connectClient(generateMedia);

    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain("generate_media");

    const res: unknown = await client.callTool({
      name: "generate_media",
      arguments: { prompt: "a friendly robot", format: "square" },
    });
    expect(isError(res)).toBe(false);
    expect(generateMedia).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: "a friendly robot", format: "square" }),
    );
    const text = textOf(res);
    expect(text).toContain("42");
    expect(text).toContain("/cms-api/media/file/generated.webp");
  });

  it("generate_media surfaces a renderer failure as a tool error", async () => {
    const generateMedia = vi.fn(() =>
      Promise.reject(new Error("S3 storage is not configured")),
    );
    const client = await connectClient(generateMedia);
    const res: unknown = await client.callTool({
      name: "generate_media",
      arguments: { prompt: "x" },
    });
    expect(isError(res)).toBe(true);
    expect(textOf(res)).toContain("S3 storage is not configured");
  });
});

describe("kit_updates (Dream's release notes)", () => {
  const report: KitUpdatesReport = {
    kit: { installed: "2.17.0", latest: "2.18.0", updateAvailable: true },
    modules: [
      { slug: "chat", name: "AI Chat", version: "1.7.0", source: "kit" },
    ],
    entries: [
      {
        title: "Dream Starter Kit 2.18.0",
        version: "2.18.0",
        date: "2026-12-05T07:09:29.000Z",
        categories: [],
        url: "https://github.com/vpv-group/dream-starter-kit/releases/tag/v2.18.0",
        text: "- feat(updates): Claude finishes update PRs (#334)",
        source: "github-release",
      },
    ],
    matching: 1,
    changelogPage: "https://www.meetdream.com/changelog",
    problems: [],
  };

  it("is not registered, nor mentioned, when the host doesn't inject it", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).not.toContain("kit_updates");
    expect(client.getInstructions()).not.toContain("kit_updates");
  });

  it("is read-only, passes the filters through and returns the host's report", async () => {
    const kitUpdates = vi.fn(() => Promise.resolve(report));
    const client = await connectClient(undefined, { kitUpdates });

    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "kit_updates");
    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(client.getInstructions()).toContain("kit_updates");

    const res: unknown = await client.callTool({
      name: "kit_updates",
      arguments: { since: "installed", limit: 3 },
    });
    expect(isError(res)).toBe(false);
    expect(kitUpdates).toHaveBeenCalledWith({
      since: "installed",
      query: undefined,
      limit: 3,
    });
    expect(JSON.parse(textOf(res))).toEqual(report);
  });

  it("rejects a limit above 20 at the schema layer", async () => {
    const kitUpdates = vi.fn(() => Promise.resolve(report));
    const client = await connectClient(undefined, { kitUpdates });
    const res: unknown = await client.callTool({
      name: "kit_updates",
      arguments: { limit: 500 },
    });
    expect(isError(res)).toBe(true);
    expect(kitUpdates).not.toHaveBeenCalled();
  });

  it("turns a host failure into a tool error", async () => {
    const kitUpdates = vi.fn(() => Promise.reject(new Error("offline")));
    const client = await connectClient(undefined, { kitUpdates });
    const res: unknown = await client.callTool({
      name: "kit_updates",
      arguments: {},
    });
    expect(isError(res)).toBe(true);
    expect(textOf(res)).toContain("offline");
  });

  it("is a core tool: Partner callers (coreTools: false) don't get it", async () => {
    const kitUpdates = vi.fn(() => Promise.resolve(report));
    const client = await connectClient(undefined, {
      kitUpdates,
      coreTools: false,
      // A Partner gets only modules' tools.
      extraTools: [
        {
          name: "crm_list_deals",
          title: "List deals",
          description: "Deals you can see.",
          inputSchema: {},
          readOnly: true,
          run: () => Promise.resolve([]),
        },
      ],
    });
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["crm_list_deals"]);
  });
});

describe("host-supplied (module) tools and collections", () => {
  it("registers extra tools and returns their JSON result", async () => {
    const run = vi.fn((args: Record<string, unknown>) =>
      Promise.resolve({ echoed: args.q }),
    );
    const client = await connectClient(undefined, {
      extraTools: [
        {
          name: "demo_echo",
          title: "Echo",
          description: "Echo q back.",
          inputSchema: { q: z.string() },
          readOnly: true,
          run,
        },
      ],
    });
    const { tools } = await client.listTools();
    const echo = tools.find((t) => t.name === "demo_echo");
    expect(echo?.annotations?.readOnlyHint).toBe(true);
    const res = (await client.callTool({
      name: "demo_echo",
      arguments: { q: "hi" },
    })) as { structuredContent?: unknown };
    expect(res.structuredContent).toEqual({ echoed: "hi" });
    expect(run).toHaveBeenCalledWith({ q: "hi" });
  });

  it("sends destructive and idempotent hints for write tools", async () => {
    const client = await connectClient(undefined, {
      extraTools: [
        {
          name: "demo_delete",
          title: "Delete",
          description: "Deletes.",
          inputSchema: {},
          destructive: true,
          idempotent: true,
          run: () => Promise.resolve(null),
        },
        {
          name: "demo_write",
          title: "Write",
          description: "Writes.",
          inputSchema: {},
          run: () => Promise.resolve(null),
        },
      ],
    });
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === "demo_delete")?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
    });
    // Declares nothing: a write that may be destructive (MCP defaults).
    expect(tools.find((t) => t.name === "demo_write")?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
    });
  });

  it("turns a thrown error into an isError result", async () => {
    const client = await connectClient(undefined, {
      extraTools: [
        {
          name: "demo_fail",
          title: "Fail",
          description: "Always fails.",
          inputSchema: {},
          run: () => Promise.reject(new Error("Staff only")),
        },
      ],
    });
    const res: unknown = await client.callTool({
      name: "demo_fail",
      arguments: {},
    });
    expect(isError(res)).toBe(true);
  });

  it("adds extra collections to list_collections and the content tools", async () => {
    const client = await connectClient(undefined, {
      extraCollections: [
        {
          slug: "demo-notes",
          label: "Notes",
          group: "Demo",
          titleField: "title",
          searchFields: ["title"],
        },
      ],
    });
    const listed = (await client.callTool({
      name: "list_collections",
      arguments: {},
    })) as { content: { text: string }[] };
    expect(listed.content[0]?.text).toContain("demo-notes");
    const res: unknown = await client.callTool({
      name: "search_content",
      arguments: { collection: "demo-notes", query: "x" },
    });
    expect(isError(res)).toBe(false);
  });
});

describe("connectInMemory (the admin assistant's session)", () => {
  const ctx = (): McpToolContext => ({
    payload: fake as unknown as Payload,
    user: { id: "u1", collection: "users", roles: ["editor"] },
    origin: "https://app.test",
  });

  it("lists tools with read-only flags only on read tools", async () => {
    const session = await connectInMemory(ctx());
    const readOnly = session.tools
      .filter((t) => t.readOnly)
      .map((t) => t.name)
      .sort();
    expect(readOnly).toEqual([
      "fetch",
      "list_collections",
      "notify_list",
      "read_content",
      "search",
      "search_content",
    ]);
    const create = session.tools.find((t) => t.name === "create_content");
    expect(create?.readOnly).toBe(false);
    expect(create?.inputSchema).toMatchObject({ type: "object" });
    expect(session.instructions).toContain("list_collections");
    await session.close();
  });

  it("offers kit_updates as a read tool when the host injects it", async () => {
    const session = await connectInMemory({
      ...ctx(),
      kitUpdates: () => Promise.reject(new Error("not called")),
    });
    expect(session.tools.find((t) => t.name === "kit_updates")?.readOnly).toBe(
      true,
    );
    await session.close();
  });

  it("runs a call as the context's user", async () => {
    const session = await connectInMemory(ctx());
    const res = await session.call("search_content", {
      collection: "posts",
      query: "hello",
    });
    expect(res.isError).toBe(false);
    expect(res.text).toContain("Hello world");
    const [args] = (
      fake.find.mock.calls as unknown as [
        { overrideAccess?: boolean; user?: { id?: string } },
      ][]
    ).at(-1) ?? [undefined];
    expect(args?.overrideAccess).toBe(false);
    expect(args?.user?.id).toBe("u1");
    await session.close();
  });
});
