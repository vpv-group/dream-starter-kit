import { beforeEach, describe, expect, it, vi } from "vitest";

import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { buildCallerMcpContext } from "./staff-context";

/**
 * /oauth/authorize approves a person by their role in the database, so /mcp
 * must not refuse them over the state of their `cms.users` copy.
 */
interface Row {
  id: number;
  supabaseUserId: string;
  roles: string[];
  deletedAt?: string;
}

interface FakeDb {
  rows: Row[];
  access: unknown;
  permissions: { key: string; level: string }[];
  mirrored: number;
}

const db = vi.hoisted<FakeDb>(() => ({
  rows: [],
  access: null,
  permissions: [],
  mirrored: 0,
}));

vi.mock("~/mod/registry.server.generated", () => ({ modMcp: {} }));
vi.mock("~/lib/mod/host-github", () => ({ hostServices: {} }));
vi.mock("~/lib/mod/enabled", () => ({ isModuleEnabled: vi.fn() }));
vi.mock("~/lib/mod/changelog", () => ({ loadKitUpdates: vi.fn() }));
vi.mock("~/lib/mcp/generate-media", () => ({ generateMediaAsset: vi.fn() }));
vi.mock("~/lib/site-url", () => ({ getSiteUrl: () => "https://example.com" }));
vi.mock("~/lib/supabase/caller-client", () => ({
  callerClientAvailable: () => false,
  createCallerClient: vi.fn(),
}));
vi.mock("~/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: (fn: string) =>
      Promise.resolve({
        data: fn === "user_access" ? db.access : db.permissions,
        error: null,
      }),
    auth: {
      admin: {
        getUserById: (id: string) =>
          Promise.resolve({ data: { user: { id, user_metadata: {} } } }),
      },
    },
  }),
}));
vi.mock("~/lib/cms/payload-client", () => ({
  getPayloadClient: () =>
    Promise.resolve({
      find: () =>
        Promise.resolve({ docs: db.rows.filter((r) => !r.deletedAt) }),
    }),
}));
vi.mock("~/lib/cms/mirror-user", () => ({
  // Like the real one: creates a missing row, never revives a trashed one.
  ensureCmsUser: ({ id }: { id: string }) => {
    db.mirrored++;
    if (db.rows.length === 0) {
      db.rows.push({ id: 1, supabaseUserId: id, roles: ["member"] });
    }
    return Promise.resolve(true);
  },
}));

const row = (over: Partial<Row> = {}): Row => ({
  id: 1,
  supabaseUserId: "u1",
  roles: ["admin"],
  ...over,
});

beforeEach(() => {
  db.rows = [row()];
  db.access = { role: "owner", kind: "staff", partner_org_id: null, mcp: true };
  db.permissions = [{ key: CORE_PERMISSIONS.content, level: "all" }];
  db.mirrored = 0;
});

describe("buildCallerMcpContext for staff", () => {
  it("accepts staff whose Users entry still says member", async () => {
    db.rows = [row({ roles: ["member"] })];
    const ctx = await buildCallerMcpContext("u1");
    expect(ctx?.user).toMatchObject({ id: 1, role: "owner" });
    expect(db.mirrored).toBe(0);
  });

  it("gives them their role's permissions, not the entry's", async () => {
    // A custom staff role reads "member" in the legacy roles[].
    db.access = { role: "support", kind: "staff", mcp: true };
    db.rows = [row({ roles: ["member"] })];
    const user = (await buildCallerMcpContext("u1"))?.user ?? null;
    expect(can(user, CORE_PERMISSIONS.content, "all")).toBe(true);
    expect(can(user, CORE_PERMISSIONS.settings, "all")).toBe(false);
  });

  it("creates a missing Users entry instead of refusing", async () => {
    db.rows = [];
    expect((await buildCallerMcpContext("u1"))?.user).toMatchObject({ id: 1 });
    expect(db.mirrored).toBe(1);
  });

  it("keeps a trashed person out", async () => {
    db.rows = [row({ deletedAt: "2026-01-01" })];
    expect(await buildCallerMcpContext("u1")).toBeNull();
  });

  it("refuses a role that can't use the MCP server, and members", async () => {
    db.access = { role: "author", kind: "staff", mcp: false };
    expect(await buildCallerMcpContext("u1")).toBeNull();
    db.access = { role: "member", kind: "member", mcp: true };
    expect(await buildCallerMcpContext("u1")).toBeNull();
  });
});
