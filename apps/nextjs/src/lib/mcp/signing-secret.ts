/**
 * Where the remote MCP server's signing secret comes from (docs/MCP.md →
 * Signing secret). It signs OAuth access tokens and consent tickets.
 *
 * 1. `MCP_JWT_SECRET` in the env, when set, always wins.
 * 2. Otherwise the kit provisions one in Supabase Vault the first time it is
 *    needed (`kit_mcp_signing_secret()`, which creates it on first call) and
 *    keeps it there, so a fresh site serves `/mcp` with no manual step.
 *
 * `MCP_ENABLED=off` is the kill switch and is checked separately.
 *
 * Pure (the Vault read is injected) so the precedence and caching are
 * unit-testable without a database.
 */

export interface SigningSecretSource {
  /** `MCP_JWT_SECRET`, when set. */
  envSecret?: string | null;
  /** Read (creating on first call) the Vault-provisioned secret. */
  loadProvisioned: () => Promise<string | null>;
}

/**
 * A resolver that caches the provisioned secret for the life of the server
 * instance. A failed or empty read is not cached, so the next request tries
 * again (e.g. while the migration that defines the function hasn't run).
 */
export function createSigningSecretResolver(
  source: SigningSecretSource,
  log: Pick<Console, "warn"> = console,
): () => Promise<string | null> {
  let cached: Promise<string | null> | null = null;
  return () => {
    if (source.envSecret) return Promise.resolve(source.envSecret);
    cached ??= source
      .loadProvisioned()
      .then((secret) => {
        if (secret) return secret;
        cached = null; // empty or missing: ask again next time
        return null;
      })
      .catch((error: unknown) => {
        cached = null;
        log.warn(
          "[mcp] couldn't read or provision the signing secret in Supabase Vault — /mcp is off until it can",
          error instanceof Error ? error.message : error,
        );
        return null;
      });
    return cached;
  };
}
