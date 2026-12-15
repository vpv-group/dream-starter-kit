import "server-only";

import type { McpOAuthConfig, McpStoreClient } from "@acme/mcp";

import { env } from "~/env";
import { requestOrigin } from "~/lib/mcp/origin";
import { createSigningSecretResolver } from "~/lib/mcp/signing-secret";
import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";

/**
 * App-side glue for the remote MCP server (@acme/mcp). The package is
 * framework-agnostic; here we resolve its config from the validated env + the
 * canonical site origin, and hand it the service-role client for the
 * server-only `mcp_oauth_*` tables.
 */

/**
 * The signing secret: `MCP_JWT_SECRET` when set, else the one the kit
 * provisions in Supabase Vault on first use (lib/mcp/signing-secret.ts).
 */
const resolveSigningSecret = createSigningSecretResolver({
  envSecret: env.MCP_JWT_SECRET,
  loadProvisioned: async () => {
    const { data, error } = await (
      createAdminClient() as unknown as {
        rpc: (
          fn: "kit_mcp_signing_secret",
        ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
      }
    ).rpc("kit_mcp_signing_secret");
    if (error) throw new Error(error.message);
    return typeof data === "string" ? data : null;
  },
});

/** `MCP_ENABLED=off` turns the whole MCP surface off (404). */
export function isMcpSwitchedOff(): boolean {
  return env.MCP_ENABLED === "off";
}

/**
 * MCP is ON by default: on unless `MCP_ENABLED=off`, and as long as a
 * signing secret can be had (the env's, or the Vault-provisioned one).
 */
export async function isMcpEnabled(): Promise<boolean> {
  if (isMcpSwitchedOff()) return false;
  return (await resolveSigningSecret()) !== null;
}

/**
 * The origin the MCP client used (see `requestOrigin`): what tokens are issued
 * for and what discovery documents advertise.
 */
export function getMcpOrigin(req: {
  headers: Pick<Headers, "get">;
  url?: string;
}): string {
  return requestOrigin(req.headers, getSiteUrl(), req.url);
}

export async function getMcpOAuthConfig(
  origin: string = getSiteUrl(),
): Promise<McpOAuthConfig> {
  const jwtSecret = await resolveSigningSecret();
  if (!jwtSecret) {
    throw new Error(
      "The MCP signing secret is unavailable (MCP_JWT_SECRET unset and Vault unreachable) — the MCP server is off.",
    );
  }
  return { origin, jwtSecret };
}

/**
 * Service-role client for the OAuth tables, cast to the package's minimal typed
 * schema. The tables enforce deny-all RLS, so only this (BYPASSRLS) client
 * reaches them.
 */
export function getMcpStoreClient(): McpStoreClient {
  return createAdminClient() as unknown as McpStoreClient;
}
