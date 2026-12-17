import { describe, expect, it } from "vitest";

import type { McpStoreClient } from "@acme/mcp";

import type { TokenRow } from "./ai-agents";
import {
  aiAgentsNavLinks,
  mcpStatus,
  parseRevokeTarget,
  peoplePerClient,
  revokeConnection,
  summarizeConnections,
} from "./ai-agents";

const now = new Date("2026-11-29T12:00:00Z");
const future = "2026-12-29T00:00:00Z";

const token = (over: Partial<TokenRow>): TokenRow => ({
  client_id: "c1",
  supabase_user_id: "u1",
  created_at: "2026-11-28T10:00:00Z",
  expires_at: future,
  rotated_to: null,
  revoked_at: null,
  ...over,
});

describe("mcpStatus", () => {
  it("is on by default; only MCP_ENABLED=off turns it off", () => {
    expect(mcpStatus({})).toBe("enabled");
    expect(mcpStatus({ MCP_ENABLED: "on" })).toBe("enabled");
    expect(mcpStatus({ MCP_ENABLED: "off" })).toBe("disabled");
  });

  it("is unavailable, not enabled, when the signing secret can't be read", () => {
    expect(mcpStatus({}, false)).toBe("unavailable");
    expect(mcpStatus({ MCP_ENABLED: "on" }, false)).toBe("unavailable");
    expect(mcpStatus({}, true)).toBe("enabled");
    // Switched off wins: that is why it is off.
    expect(mcpStatus({ MCP_ENABLED: "off" }, false)).toBe("disabled");
  });
});

describe("aiAgentsNavLinks", () => {
  it("always links AI Agents (the page explains when MCP is off)", () => {
    expect(aiAgentsNavLinks().map((l) => l.path)).toEqual(["/ai-agents"]);
  });
});

describe("summarizeConnections", () => {
  const clients = [
    { id: "c1", client_name: "Claude", created_at: "2026-11-01T00:00:00Z" },
    { id: "c2", client_name: " ", created_at: "2026-11-01T00:00:00Z" },
  ];

  it("lists one row per client and person, with the newest use", () => {
    const rows = summarizeConnections(
      [
        token({ created_at: "2026-11-28T10:00:00Z" }),
        token({ created_at: "2026-11-29T09:00:00Z" }),
        token({ supabase_user_id: "u2", created_at: "2026-11-27T09:00:00Z" }),
        token({ client_id: "c2", created_at: "2026-11-26T09:00:00Z" }),
      ],
      clients,
      now,
    );
    expect(rows).toEqual([
      {
        clientId: "c1",
        clientName: "Claude",
        supabaseUserId: "u1",
        lastUsedAt: "2026-11-29T09:00:00Z",
        access: "write",
      },
      expect.objectContaining({ clientId: "c1", supabaseUserId: "u2" }),
      expect.objectContaining({ clientId: "c2", clientName: "Unnamed client" }),
    ]);
  });

  it("says whether each connection is read only", () => {
    const rows = summarizeConnections(
      [
        token({ scope: "mcp:read" }),
        token({ supabase_user_id: "u2", scope: "mcp:read mcp:write" }),
        token({ supabase_user_id: "u3", scope: "mcp" }),
      ],
      clients,
      now,
    );
    expect(rows.map((r) => [r.supabaseUserId, r.access])).toEqual([
      ["u1", "read"],
      ["u2", "write"],
      ["u3", "write"],
    ]);
  });

  it("leaves out revoked, rotated and expired tokens", () => {
    expect(
      summarizeConnections(
        [
          token({ revoked_at: "2026-11-28T11:00:00Z" }),
          token({ rotated_to: "next" }),
          token({ expires_at: "2026-11-29T11:00:00Z" }),
        ],
        clients,
        now,
      ),
    ).toEqual([]);
  });
});

describe("peoplePerClient", () => {
  it("counts the people connected to each client", () => {
    const counts = peoplePerClient([
      { clientId: "c1", supabaseUserId: "u1" },
      { clientId: "c1", supabaseUserId: "u2" },
      { clientId: "c1", supabaseUserId: "u2" },
      { clientId: "c2", supabaseUserId: "u1" },
    ]);
    expect(counts.get("c1")).toBe(2);
    expect(counts.get("c2")).toBe(1);
    expect(counts.get("c3")).toBeUndefined();
  });
});

describe("parseRevokeTarget", () => {
  const user = "5b1f6f0e-8a52-4d0f-9d3a-0c7f2f0a9b11";

  it("names one person's connection", () => {
    expect(parseRevokeTarget({ clientId: "c1", supabaseUserId: user })).toEqual(
      { clientId: "c1", supabaseUserId: user },
    );
  });

  it("names the client for everyone only when asked outright", () => {
    expect(parseRevokeTarget({ clientId: "c1", everyone: true })).toEqual({
      clientId: "c1",
      supabaseUserId: null,
    });
    // Leaving the person out is not "everyone".
    expect(parseRevokeTarget({ clientId: "c1" })).toBeNull();
    expect(parseRevokeTarget({ clientId: "c1", everyone: false })).toBeNull();
    expect(
      parseRevokeTarget({ clientId: "c1", supabaseUserId: null }),
    ).toBeNull();
  });

  it("refuses a person and everyone together, and malformed input", () => {
    expect(
      parseRevokeTarget({
        clientId: "c1",
        supabaseUserId: user,
        everyone: true,
      }),
    ).toBeNull();
    expect(
      parseRevokeTarget({ clientId: "c1", supabaseUserId: "not-a-uuid" }),
    ).toBeNull();
    expect(parseRevokeTarget({ clientId: "", everyone: true })).toBeNull();
    expect(parseRevokeTarget({ everyone: true })).toBeNull();
    expect(parseRevokeTarget(null)).toBeNull();
    expect(parseRevokeTarget("c1")).toBeNull();
  });
});

/**
 * The slice of the query builder `revokeConnection` uses, over rows in
 * memory: update → eq/is filters → select returns the rows it changed.
 */
function fakeStore(rows: (TokenRow & { token_hash: string })[]) {
  const db = {
    from: () => ({
      update: (patch: Partial<TokenRow>) => {
        const filters: ((row: TokenRow) => boolean)[] = [];
        const query = {
          eq: (column: keyof TokenRow, value: unknown) => {
            filters.push((row) => row[column] === value);
            return query;
          },
          is: (column: keyof TokenRow, value: null) => {
            filters.push((row) => (row[column] ?? null) === value);
            return query;
          },
          select: () => {
            const hit = rows.filter((row) => filters.every((f) => f(row)));
            for (const row of hit) Object.assign(row, patch);
            return Promise.resolve({
              data: hit.map((row) => ({ token_hash: row.token_hash })),
              error: null,
            });
          },
        };
        return query;
      },
    }),
  };
  return db as unknown as McpStoreClient;
}

describe("revokeConnection", () => {
  const rows = () => [
    { ...token({}), token_hash: "a" },
    { ...token({ supabase_user_id: "u2" }), token_hash: "b" },
    { ...token({ client_id: "c2" }), token_hash: "c" },
    {
      ...token({ revoked_at: "2026-11-28T11:00:00Z" }),
      token_hash: "d",
    },
  ];
  const revoked = (list: ReturnType<typeof rows>) =>
    list
      .filter((r) => r.revoked_at === now.toISOString())
      .map((r) => r.token_hash);

  it("ends a client's tokens for one person only", async () => {
    const list = rows();
    expect(await revokeConnection(fakeStore(list), "c1", "u1", now)).toBe(1);
    expect(revoked(list)).toEqual(["a"]);
  });

  it("ends a client's tokens for everyone, and no other client's", async () => {
    const list = rows();
    expect(await revokeConnection(fakeStore(list), "c1", null, now)).toBe(2);
    expect(revoked(list)).toEqual(["a", "b"]);
    // The other client stays connected; an earlier revocation keeps its time.
    expect(list[2]?.revoked_at).toBeNull();
    expect(list[3]?.revoked_at).toBe("2026-11-28T11:00:00Z");
  });
});
