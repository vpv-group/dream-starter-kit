import "server-only";

import type { Json } from "@acme/api";
import type { McpToolContext } from "@acme/mcp";
import type { PermissionMap } from "@acme/mod-kit/permissions";
import type { ModMcpContext } from "@acme/mod-kit/server";
import { resolvePayloadUser, resolveStaffPayloadUser } from "@acme/mcp";
import { toPermissionMap } from "@acme/mod-kit/permissions";

import { generateMediaAsset } from "~/lib/mcp/generate-media";
import { loadKitUpdates } from "~/lib/mod/changelog";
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

/** What the database says about a caller (public.user_access). */
interface CallerAccess {
  role: string;
  kind: "staff" | "partner" | "member";
  partner_org_id: string | null;
  mcp: boolean;
}

async function callerAccess(userId: string): Promise<CallerAccess | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("user_access", { _user: userId });
  if (error || !data) return null;
  return data as unknown as CallerAccess;
}

async function callerPermissions(userId: string): Promise<PermissionMap> {
  const { data } = await createAdminClient().rpc("user_permissions", {
    _user: userId,
  });
  return toPermissionMap(data);
}

/**
 * The `cms.users` row of someone the database says is staff, carrying their
 * role and permissions the way /admin's sign-in does (payload/auth/
 * supabase-strategy.ts). Their role decides, not the row's legacy `roles[]`,
 * which can be out of date and reads "member" for a custom staff role. A
 * missing row is created: /oauth/authorize already approved this person, so
 * refusing them here would look like a broken connection. A trashed person
 * stays locked out (`null`).
 */
async function staffUser(
  payload: Awaited<ReturnType<typeof getPayloadLazy>>,
  supabaseUserId: string,
  role: string,
  permissions: PermissionMap,
): Promise<McpToolContext["user"] | null> {
  let user = await resolvePayloadUser(payload, supabaseUserId);
  if (!user) {
    const { data } =
      await createAdminClient().auth.admin.getUserById(supabaseUserId);
    if (!data.user) return null;
    const { ensureCmsUser } = await import("~/lib/cms/mirror-user");
    await ensureCmsUser({
      id: data.user.id,
      email: data.user.email,
      metadata: data.user.user_metadata,
    });
    user = await resolvePayloadUser(payload, supabaseUserId);
  }
  if (!user) return null;
  return {
    ...user,
    role,
    _roleKind: "staff",
    _permissions: permissions,
  } as McpToolContext["user"];
}

/**
 * The MCP tool context for one staff member: their `cms.users` row, the
 * enabled modules' tools, and the media renderer. `null` when the Supabase
 * user isn't staff, can't use the MCP server, or is trashed. Shared by the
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
  const access = await callerAccess(supabaseUserId);
  // A staff role without `mcp.use` can't connect (Roles & Permissions).
  if (access && (access.kind !== "staff" || !access.mcp)) return null;
  const permissions = await callerPermissions(supabaseUserId);
  const user = access
    ? await staffUser(payload, supabaseUserId, access.role, permissions)
    : // The database couldn't say: go by the CMS copy of the role.
      await resolveStaffPayloadUser(payload, supabaseUserId);
  if (!user) return null;
  const cmsUser = user as unknown as ModMcpContext["cmsUser"];
  return withModuleTools(
    {
      payload,
      user,
      origin: getSiteUrl(),
      // Inject the server-only image renderer so @acme/mcp stays
      // framework-agnostic. Runs as this staff user (overrideAccess: false)
      // — see generate-media.ts.
      generateMedia: (args) => generateMediaAsset(payload, user, args),
      // Dream's release notes + this site's versions (`kit_updates`), fetched
      // and cached here so @acme/mcp makes no network calls of its own.
      kitUpdates: loadKitUpdates,
    },
    {
      kind: "staff",
      userId: supabaseUserId,
      cmsRoles: (cmsUser.roles ?? []).filter(
        (r): r is string => typeof r === "string",
      ),
      role: access?.role,
      permissions,
    },
    opts.via,
  );
}

/**
 * The MCP tool context for whoever holds a verified token: staff (above), or
 * a Partner user holding `mcp.use` (docs/ROLES.md) — who gets no core CMS
 * tools, only the modules built for partners (`ModMcpExtension.partners`),
 * each limiting its grant to the partner's assigned records. `null` = 403.
 */
export async function buildCallerMcpContext(
  supabaseUserId: string,
): Promise<McpToolContext | null> {
  const access = await callerAccess(supabaseUserId);
  if (!access?.mcp) return null;
  if (access.kind === "staff") return buildStaffMcpContext(supabaseUserId);
  if (access.kind !== "partner") return null;

  const payload = await getPayloadLazy();
  const user = await resolvePayloadUser(payload, supabaseUserId);
  if (!user) return null;
  const permissions = await callerPermissions(supabaseUserId);
  const ctx = await withModuleTools(
    { payload, user, origin: getSiteUrl(), coreTools: false },
    {
      kind: "partner",
      userId: supabaseUserId,
      role: access.role,
      permissions,
      partnerOrgId: access.partner_org_id,
      cmsRoles: [],
    },
    "mcp",
  );
  return ctx;
}

/**
 * Installed + enabled modules' tools (manifest `server.mcp`). They get a
 * client acting as the caller (RLS applies) and the service-role client for
 * system work; each module's `authorize` decides what this caller sees.
 */
async function withModuleTools(
  base: McpToolContext,
  principal: ModMcpContext["principal"],
  via: "mcp" | "assistant",
): Promise<McpToolContext> {
  if (Object.keys(modMcp).length === 0) return base;
  const supabaseUserId = principal.userId;
  const admin = createAdminClient();
  let caller: ReturnType<typeof createCallerClient> | null = null;
  const extras = await moduleMcpExtras(
    modMcp,
    isModuleEnabled,
    {
      userId: supabaseUserId,
      principal,
      cmsUser: base.user as unknown as ModMcpContext["cmsUser"],
      payload: base.payload,
      admin,
      asCaller: () => (caller ??= createCallerClient(supabaseUserId)),
      callerAvailable: callerClientAvailable(),
      origin: base.origin,
      host: hostServices,
    },
    via === "mcp"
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
                principal: principal.kind,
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
  return { ...base, ...extras };
}
