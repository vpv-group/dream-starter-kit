import { describe, expect, it } from "vitest";

import type { TokenRow } from "./ai-agents";
import { aiAgentsNavLinks, mcpStatus, summarizeConnections } from "./ai-agents";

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
  it("reads the env", () => {
    expect(mcpStatus({})).toBe("not-configured");
    expect(mcpStatus({ MCP_JWT_SECRET: "s" })).toBe("enabled");
    expect(mcpStatus({ MCP_JWT_SECRET: "s", MCP_ENABLED: "off" })).toBe(
      "disabled",
    );
  });
});

describe("aiAgentsNavLinks", () => {
  it("links AI Agents only once MCP has a signing secret", () => {
    expect(aiAgentsNavLinks("not-configured")).toEqual([]);
    expect(aiAgentsNavLinks("enabled").map((l) => l.path)).toEqual([
      "/ai-agents",
    ]);
    // Switched off with MCP_ENABLED=off: the page explains it.
    expect(aiAgentsNavLinks("disabled")).toHaveLength(1);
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
      },
      expect.objectContaining({ clientId: "c1", supabaseUserId: "u2" }),
      expect.objectContaining({ clientId: "c2", clientName: "Unnamed client" }),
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
