import "server-only";

import type { McpToolContext } from "@acme/mcp";
import type { ModMcpContext } from "@acme/mod-kit/server";
import { resolveStaffPayloadUser } from "@acme/mcp";

import { generateMediaAsset } from "~/lib/mcp/generate-media";
import { isModuleEnabled } from "~/lib/mod/enabled";
import { hostServices } from "~/lib/mod/host-github";
import { moduleMcpExtras } from "~/lib/mod/mcp-core";
import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";
import { modMcp } from "~/mod/registry.server.generated";

// Guarded (lib/cms/payload-client.ts): fails fast while the CMS database is
// down/unprovisioned instead of hammering the pooler per request, and re-runs
// the DB bootstrap when a fresh deploy's boot attempt failed.
const getPayloadLazy = async () => {
  const { getPayloadClient } = await import("~/lib/cms/payload-client");
  return getPayloadClient();
};

/**
 * The MCP tool context for one staff member: their `cms.users` row, the
 * enabled modules' tools, and the media renderer. `null` when the Supabase
 * user isn't staff (no admin/editor/author role, or trashed). Shared by the
 * remote `/mcp` route and the in-process host service (`host.mcp`).
 */
export async function buildStaffMcpContext(
  supabaseUserId: string,
): Promise<McpToolContext | null> {
  const payload = await getPayloadLazy();
  const user = await resolveStaffPayloadUser(payload, supabaseUserId);
  if (!user) return null;
  const origin = getSiteUrl();

  // Installed + enabled modules' tools (manifest `server.mcp`). They get the
  // service-role client and must apply their own finer staff checks.
  const extras =
    Object.keys(modMcp).length > 0
      ? await moduleMcpExtras(modMcp, isModuleEnabled, {
          userId: supabaseUserId,
          cmsUser: user as unknown as ModMcpContext["cmsUser"],
          payload,
          admin: createAdminClient(),
          origin,
          host: hostServices,
        })
      : {};

  return {
    payload,
    user,
    origin,
    // Inject the server-only image renderer so @acme/mcp stays framework-agnostic.
    // Runs as this staff user (overrideAccess: false) — see generate-media.ts.
    generateMedia: (args) => generateMediaAsset(payload, user, args),
    ...extras,
  };
}
