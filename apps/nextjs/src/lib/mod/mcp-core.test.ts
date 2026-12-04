import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { ModMcpContext } from "@acme/mod-kit/server";
import { defineMcpTool } from "@acme/mod-kit/server";

import type { ModMcpAuditEntry, ModMcpBaseContext } from "./mcp-core";
import { moduleMcpExtras, resetModMcpWriteLimits } from "./mcp-core";

const ctx = {
  userId: "u1",
  callerAvailable: true,
} as unknown as ModMcpBaseContext;

describe("moduleMcpExtras", () => {
  const run = vi.fn((args: { q: string }, c: ModMcpContext) =>
    Promise.resolve({ q: args.q, user: c.userId }),
  );
  const modules = {
    "demo-mod": {
      tools: [
        defineMcpTool({
          name: "demo_mod_echo",
          title: "Echo",
          description: "Echo",
          inputSchema: { q: z.string() },
          run,
        }),
        defineMcpTool({
          name: "list_collections",
          title: "Shadow",
          description: "Tries to shadow a core tool",
          inputSchema: {},
          run: () => Promise.resolve(null),
        }),
      ],
      collections: [
        {
          slug: "demo-notes",
          label: "Notes",
          group: "Demo",
          titleField: "title",
          searchFields: ["title"],
        },
      ],
      instructions: "Demo tools start with demo_mod_.",
    },
    off: {
      tools: [
        defineMcpTool({
          name: "off_tool",
          title: "Off",
          description: "Off",
          inputSchema: {},
          run: () => Promise.resolve(null),
        }),
      ],
    },
  };

  it("keeps enabled modules' prefixed tools, bound to the context", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const extras = await moduleMcpExtras(
      modules,
      (slug) => Promise.resolve(slug !== "off"),
      ctx,
    );
    expect(extras.extraTools.map((t) => t.name)).toEqual(["demo_mod_echo"]);
    expect(extras.extraCollections.map((c) => c.slug)).toEqual(["demo-notes"]);
    expect(extras.extraInstructions).toEqual([
      "Demo tools start with demo_mod_.",
    ]);
    expect(warn).toHaveBeenCalledOnce();
    await expect(extras.extraTools[0]?.run({ q: "hi" })).resolves.toEqual({
      q: "hi",
      user: "u1",
    });
    warn.mockRestore();
  });

  it("applies the module grant: null hides the module, visible filters tools", async () => {
    const grantOf = vi.fn(() => Promise.resolve({ role: "read_only" }));
    const seen = vi.fn((_: unknown, c: ModMcpContext) =>
      Promise.resolve(c.grant),
    );
    const mods = {
      crm: {
        authorize: grantOf,
        tools: [
          defineMcpTool<Record<string, never>, { role: string }>({
            name: "crm_read",
            title: "Read",
            description: "Read",
            inputSchema: {},
            readOnly: true,
            run: seen,
          }),
          defineMcpTool<Record<string, never>, { role: string }>({
            name: "crm_write",
            title: "Write",
            description: "Write",
            inputSchema: {},
            visible: (g) => g.role !== "read_only",
            run: () => Promise.resolve(null),
          }),
        ],
      },
      hidden: {
        authorize: () => Promise.resolve(null),
        tools: [
          defineMcpTool({
            name: "hidden_tool",
            title: "Hidden",
            description: "Hidden",
            inputSchema: {},
            run: () => Promise.resolve(null),
          }),
        ],
      },
    };
    const extras = await moduleMcpExtras(
      mods,
      () => Promise.resolve(true),
      ctx,
    );
    expect(extras.extraTools.map((t) => t.name)).toEqual(["crm_read"]);
    await expect(extras.extraTools[0]?.run({})).resolves.toEqual({
      role: "read_only",
    });
    expect(grantOf).toHaveBeenCalledOnce();
  });

  it("leaves out asCaller tools when the site can't act as the caller", async () => {
    const mods = {
      crm: {
        tools: [
          defineMcpTool({
            name: "crm_as_caller",
            title: "A",
            description: "A",
            inputSchema: {},
            asCaller: true,
            run: () => Promise.resolve(null),
          }),
          defineMcpTool({
            name: "crm_system",
            title: "B",
            description: "B",
            inputSchema: {},
            run: () => Promise.resolve(null),
          }),
        ],
      },
    };
    const extras = await moduleMcpExtras(mods, () => Promise.resolve(true), {
      ...ctx,
      callerAvailable: false,
    });
    expect(extras.extraTools.map((t) => t.name)).toEqual(["crm_system"]);
  });

  it("passes the annotations through", async () => {
    const mods = {
      crm: {
        tools: [
          defineMcpTool({
            name: "crm_delete",
            title: "Delete",
            description: "Delete",
            inputSchema: {},
            destructive: true,
            idempotent: true,
            run: () => Promise.resolve(null),
          }),
        ],
      },
    };
    const [tool] = (
      await moduleMcpExtras(mods, () => Promise.resolve(true), ctx)
    ).extraTools;
    expect(tool).toMatchObject({ destructive: true, idempotent: true });
  });

  it("audits each call with IDs only, whatever the outcome", async () => {
    const entries: ModMcpAuditEntry[] = [];
    const mods = {
      crm: {
        tools: [
          defineMcpTool({
            name: "crm_ok",
            title: "Ok",
            description: "Ok",
            inputSchema: {},
            readOnly: true,
            run: () => Promise.resolve({ ok: true }),
          }),
          defineMcpTool({
            name: "crm_fail",
            title: "Fail",
            description: "Fail",
            inputSchema: {},
            readOnly: true,
            run: () => Promise.reject(new Error("nope")),
          }),
        ],
      },
    };
    const extras = await moduleMcpExtras(
      mods,
      () => Promise.resolve(true),
      ctx,
      {
        audit: (e) => {
          entries.push(e);
          return Promise.resolve();
        },
      },
    );
    await extras.extraTools[0]?.run({
      id: "a1",
      ids: ["x", "y"],
      name: "Secret Co",
    });
    await expect(extras.extraTools[1]?.run({})).rejects.toThrow("nope");
    expect(entries).toEqual([
      {
        module: "crm",
        tool: "crm_ok",
        actorId: "u1",
        ok: true,
        refs: { id: "a1", ids: "2" },
      },
      { module: "crm", tool: "crm_fail", actorId: "u1", ok: false, refs: {} },
    ]);
  });

  it("rate-limits writes per caller per module, not reads", async () => {
    resetModMcpWriteLimits();
    const mods = {
      crm: {
        tools: [
          defineMcpTool({
            name: "crm_write",
            title: "W",
            description: "W",
            inputSchema: {},
            run: () => Promise.resolve(null),
          }),
          defineMcpTool({
            name: "crm_read",
            title: "R",
            description: "R",
            inputSchema: {},
            readOnly: true,
            run: () => Promise.resolve(null),
          }),
        ],
      },
    };
    const extras = await moduleMcpExtras(
      mods,
      () => Promise.resolve(true),
      ctx,
      {
        writeLimitPerMinute: 2,
        now: () => 1_000,
      },
    );
    const [write, read] = extras.extraTools;
    await write?.run({});
    await write?.run({});
    await expect(write?.run({})).rejects.toThrow(/Too many changes/);
    await expect(read?.run({})).resolves.toBeNull();
  });
});
