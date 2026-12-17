/**
 * OAuth scopes for the MCP server: `mcp:read` and `mcp:write`.
 *
 * A token with only `mcp:read` can call the tools annotated
 * `readOnlyHint: true`; every other tool (writes, and any tool without
 * annotations) needs `mcp:write`. `mcp:write` includes reading. A client that
 * asks for no scope gets both, as before scopes existed, and tokens issued
 * before then carry the legacy `mcp` scope, which also means both. A client
 * that asks only for scopes this server doesn't issue gets read only.
 *
 * Fine-grained authorization stays with Payload's access control (and each
 * module's grant): a scope only narrows what the person could already do.
 *
 * Pure (no `server-only`): unit-testable directly.
 */

export const MCP_READ_SCOPE = "mcp:read";
export const MCP_WRITE_SCOPE = "mcp:write";
/** Issued before `mcp:read` / `mcp:write`; means both. */
export const LEGACY_MCP_SCOPE = "mcp";

/** The scopes this server advertises, in discovery metadata. */
export const MCP_SCOPES = [MCP_READ_SCOPE, MCP_WRITE_SCOPE] as const;

/** What a token may do with tools: read only, or read and change. */
export type McpAccess = "read" | "write";

const FULL_SCOPE = `${MCP_READ_SCOPE} ${MCP_WRITE_SCOPE}`;

const split = (scope: string | null | undefined): string[] =>
  (scope ?? "").split(/\s+/).filter(Boolean);

/** The access a granted scope string carries. */
export function scopeAccess(scope: string | null | undefined): McpAccess {
  const parts = split(scope);
  return parts.includes(MCP_WRITE_SCOPE) || parts.includes(LEGACY_MCP_SCOPE)
    ? "write"
    : "read";
}

/** The canonical scope string for an access level. */
export function scopeFor(access: McpAccess): string {
  return access === "write" ? FULL_SCOPE : MCP_READ_SCOPE;
}

/**
 * The scope to grant for a requested `scope` parameter (RFC 6749 §3.3).
 * `mcp:write` includes `mcp:read`. No `scope` at all means both, so clients
 * written before scopes keep working. Unknown scopes are ignored (the server
 * may grant less than asked), and a request that names only scopes this
 * server doesn't issue (`openid`, or a typo such as `mcp:reads`) gets read
 * only: it asked for something, and nothing it asked for allows changes.
 */
export function grantedScope(requested: string | null | undefined): string {
  const parts = split(requested);
  if (parts.includes(MCP_WRITE_SCOPE) || parts.includes(LEGACY_MCP_SCOPE)) {
    return FULL_SCOPE;
  }
  if (parts.length > 0) return MCP_READ_SCOPE;
  return FULL_SCOPE;
}

/**
 * A refresh may ask for the same or a narrower scope (RFC 6749 §6). Returns
 * the scope to issue, or `null` when the request asks for more than the
 * original grant.
 */
export function narrowedScope(
  original: string | null | undefined,
  requested: string | null | undefined,
): string | null {
  const originalAccess = scopeAccess(original ?? LEGACY_MCP_SCOPE);
  if (!split(requested).length) return scopeFor(originalAccess);
  const parts = split(requested);
  const known = parts.filter(
    (p) =>
      p === MCP_READ_SCOPE || p === MCP_WRITE_SCOPE || p === LEGACY_MCP_SCOPE,
  );
  if (known.length !== parts.length) return null;
  const asked = scopeAccess(requested);
  if (asked === "write" && originalAccess === "read") return null;
  return scopeFor(asked);
}
