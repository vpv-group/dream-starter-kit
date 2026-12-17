import { z } from "zod/v4";

import type { McpStoreClient } from "@acme/mcp";
import type { McpAccess } from "@acme/mcp/scopes";
import { scopeAccess } from "@acme/mcp/scopes";

/**
 * Channels → AI Agents (PLAN §11.25): the MCP clients (Claude, ChatGPT,
 * Cursor, …) staff have connected to this site's remote MCP server, and a
 * way to cut one off.
 *
 * A connection is a client + the staff member who signed it in, kept alive
 * by a refresh token (`mcp_refresh_tokens`, rotated on every refresh). One
 * that still holds a live token is connected; its newest token's creation is
 * the last time it refreshed its access, which the page shows as Last Used.
 * Revoking ends every refresh token of that client for that person (or, "for
 * everyone", for every person who connected it); the access token it already
 * holds (stateless, one hour) runs out by itself.
 */
export type McpStatus = "enabled" | "disabled" | "unavailable";

/**
 * The MCP server is on by default: its signing secret comes from
 * `MCP_JWT_SECRET` or is provisioned in Supabase Vault (lib/mcp/config.ts).
 * `MCP_ENABLED=off` turns it off. It is "unavailable" when it is switched on
 * but the signing secret can't be read (`secretAvailable` false, from
 * `isMcpEnabled()`): `/mcp` answers 404 in that state, so the page must not
 * say Enabled.
 */
export function mcpStatus(
  env: { MCP_ENABLED?: string | null },
  secretAvailable = true,
): McpStatus {
  if (env.MCP_ENABLED === "off") return "disabled";
  return secretAvailable ? "enabled" : "unavailable";
}

export interface TokenRow {
  client_id: string;
  supabase_user_id: string;
  created_at: string;
  expires_at: string;
  rotated_to: string | null;
  revoked_at: string | null;
  /** The OAuth scope granted (`mcp:read`, `mcp:read mcp:write`, legacy `mcp`). */
  scope?: string | null;
}

export interface ClientRow {
  id: string;
  client_name: string | null;
  created_at: string;
}

export interface Connection {
  clientId: string;
  clientName: string;
  supabaseUserId: string;
  /** When it last refreshed its access (its newest refresh token). */
  lastUsedAt: string;
  /** Read only (`mcp:read`) or read and change, from its newest token. */
  access: McpAccess;
}

/** A trimmed name, or the fallback when it is missing or blank. */
export function nameOr(name: string | null | undefined, fallback: string) {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  return fallback;
}

/** One row per client + person that still holds a live refresh token. */
export function summarizeConnections(
  tokens: TokenRow[],
  clients: ClientRow[],
  now = new Date(),
): Connection[] {
  const names = new Map(clients.map((c) => [c.id, c.client_name]));
  const byKey = new Map<string, Connection>();
  for (const token of tokens) {
    const live =
      !token.revoked_at &&
      !token.rotated_to &&
      new Date(token.expires_at).getTime() > now.getTime();
    if (!live) continue;
    const key = `${token.client_id}\u0000${token.supabase_user_id}`;
    const seen = byKey.get(key);
    if (seen && seen.lastUsedAt >= token.created_at) continue;
    byKey.set(key, {
      clientId: token.client_id,
      clientName: nameOr(names.get(token.client_id), "Unnamed client"),
      supabaseUserId: token.supabase_user_id,
      lastUsedAt: token.created_at,
      access: scopeAccess(token.scope ?? "mcp"),
    });
  }
  return [...byKey.values()].sort((a, b) =>
    b.lastUsedAt.localeCompare(a.lastUsedAt),
  );
}

/** Live connections, newest first (service-role client: the tables deny RLS). */
export async function listConnections(
  db: McpStoreClient,
  now = new Date(),
): Promise<Connection[]> {
  const { data: tokens, error } = await db
    .from("mcp_refresh_tokens")
    .select(
      "client_id, supabase_user_id, created_at, expires_at, rotated_to, revoked_at, scope",
    )
    .is("revoked_at", null)
    .is("rotated_to", null)
    .gt("expires_at", now.toISOString())
    .limit(1000);
  if (error) throw new Error(`mcp tokens: ${error.message}`);
  const rows: TokenRow[] = tokens;
  const clientIds = [...new Set(rows.map((t) => t.client_id))];
  if (clientIds.length === 0) return [];
  const { data: clients, error: clientError } = await db
    .from("mcp_oauth_clients")
    .select("id, client_name, created_at")
    .in("id", clientIds);
  if (clientError) throw new Error(`mcp clients: ${clientError.message}`);
  return summarizeConnections(rows, clients, now);
}

/**
 * How many people hold a live connection of each client, by client id: the
 * page offers "for everyone" on a client more than one person connected.
 */
export function peoplePerClient(
  connections: Pick<Connection, "clientId" | "supabaseUserId">[],
): Map<string, number> {
  const people = new Map<string, Set<string>>();
  for (const c of connections) {
    const set = people.get(c.clientId) ?? new Set<string>();
    set.add(c.supabaseUserId);
    people.set(c.clientId, set);
  }
  return new Map([...people].map(([id, set]) => [id, set.size]));
}

const clientIdSchema = z.string().min(1).max(200);
const revokeTargetSchema = z.union([
  z.strictObject({ clientId: clientIdSchema, supabaseUserId: z.uuid() }),
  z.strictObject({ clientId: clientIdSchema, everyone: z.literal(true) }),
]);

/**
 * What a Revoke request names: one person's connection of a client
 * (`{ clientId, supabaseUserId }`), or the client for everyone who connected
 * it (`{ clientId, everyone: true }`). "Everyone" has to be said outright: a
 * request that merely leaves the person out, or names both, is refused
 * (null).
 */
export function parseRevokeTarget(
  body: unknown,
): { clientId: string; supabaseUserId: string | null } | null {
  const parsed = revokeTargetSchema.safeParse(body);
  if (!parsed.success) return null;
  return {
    clientId: parsed.data.clientId,
    supabaseUserId:
      "supabaseUserId" in parsed.data ? parsed.data.supabaseUserId : null,
  };
}

/**
 * End a client's access: for one person, or (`supabaseUserId` null) for
 * everyone who connected it. Returns how many tokens it ended.
 */
export async function revokeConnection(
  db: McpStoreClient,
  clientId: string,
  supabaseUserId: string | null,
  now = new Date(),
): Promise<number> {
  let query = db
    .from("mcp_refresh_tokens")
    .update({ revoked_at: now.toISOString() })
    .eq("client_id", clientId)
    .is("revoked_at", null);
  if (supabaseUserId) query = query.eq("supabase_user_id", supabaseUserId);
  const { data, error } = await query.select("token_hash");
  if (error) throw new Error(`mcp revoke: ${error.message}`);
  return data.length;
}

/**
 * The sidebar's AI Agents link (Channels). The MCP server is on by default,
 * so the link is always there; when it is switched off (`MCP_ENABLED=off`)
 * the page says so.
 */
export function aiAgentsNavLinks() {
  return [
    {
      id: "nav-ai-agents",
      label: "AI Agents",
      path: "/ai-agents",
      section: "channels",
      order: 50,
    } as const,
  ];
}
