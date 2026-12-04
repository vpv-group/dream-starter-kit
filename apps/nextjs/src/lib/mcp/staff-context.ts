import "server-only";

import type { Json } from "@acme/api";
import type { McpToolContext } from "@acme/mcp";
import type { ModMcpContext } from "@acme/mod-kit/server";
import { resolveStaffPayloadUser } from "@acme/mcp";

import { generateMediaAsset } from "~/lib/mcp/generate-media";
import { isModuleEnabled } from "~/lib/mod/enabled";
import { hostServices } from "~/lib/mod/host-github";
import { moduleMcpExtras } from "~/lib/mod/mcp-core";
import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";
import {
  callerClientAvailable,
  createCallerClient,
} from "~/lib/supabase/caller-client";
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
  opts: {
    /**
     * Where the calls come from. Remote `/mcp` calls audit each module tool
     * call here; the in-process assistant (`host.mcp`) audits every call
     * itself (withAudit), so it passes "assistant" to avoid double rows.
     */
    via: "mcp" | "assistant";
  } = { via: "mcp" },
): Promise<McpToolContext | null> {
  const payload = await getPayloadLazy();
  const user = await resolveStaffPayloadUser(payload, supabaseUserId);
  if (!user) return null;
  const origin = getSiteUrl();

  // Installed + enabled modules' tools (manifest `server.mcp`). They get a
  // client acting as the caller (RLS applies) and the service-role client
  // for system work; each module's `authorize` decides what this caller sees.
  let extras = {};
  if (Object.keys(modMcp).length > 0) {
    const admin = createAdminClient();
    let caller: ReturnType<typeof createCallerClient> | null = null;
    const cmsUser = user as unknown as ModMcpContext["cmsUser"];
    extras = await moduleMcpExtras(
      modMcp,
      isModuleEnabled,
      {
        userId: supabaseUserId,
        principal: {
          kind: "staff",
          userId: supabaseUserId,
          cmsRoles: (cmsUser.roles ?? []).filter(
            (r): r is string => typeof r === "string",
          ),
        },
        cmsUser,
        payload,
        admin,
        asCaller: () => (caller ??= createCallerClient(supabaseUserId)),
        callerAvailable: callerClientAvailable(),
        origin,
        host: hostServices,
      },
      opts.via === "mcp"
        ? {
            audit: async (entry) => {
              const { error } = await admin.rpc("audit_log_event", {
                _action: "mcp.tool_call",
                _actor_id: entry.actorId,
                _actor_type: "user",
                _entity_type: "mcp_tool",
                _entity_id: entry.tool,
                _meta: {
                  via: "mcp",
                  module: entry.module,
                  ok: entry.ok,
                  ...entry.refs,
                } as Json,
              });
              if (error) throw new Error(error.message);
            },
          }
        : {},
    );
  }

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
