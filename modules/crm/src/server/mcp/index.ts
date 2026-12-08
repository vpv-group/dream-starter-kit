import "server-only";

import type { ModMcpContext, ModMcpExtension } from "@acme/mod-kit/server";

import type { CrmGrant } from "./authz";
import { accountTools } from "./accounts";
import { activityTools } from "./activities";
import { adminTools } from "./admin";
import { CRM_ROLES } from "./authz";
import { contextTools, currentScope } from "./context";
import { recordTools } from "./records";
import { reportTools } from "./reports";
import { callerDb } from "./shared";

export type { CrmGrant, CrmPartnerGrant, CrmStaffGrant } from "./authz";
export { limitToGrant } from "./authz";

/**
 * Who this caller is in the CRM, once per MCP request: their CRM (staff:
 * the company CRM) and role, asked of the database as the caller
 * (mod_crm_current_scope). No CRM yet → a grant without scope or role, so
 * only crm_whoami is offered (it explains how to get one). Every tool runs
 * as the caller; RLS and the triggers still decide every read and write.
 */
export async function authorize(ctx: ModMcpContext): Promise<CrmGrant | null> {
  if (!ctx.callerAvailable) return null;
  if (ctx.principal.kind === "partner") return authorizePartner(ctx);
  const scope = await currentScope(callerDb(ctx as ModMcpContext<CrmGrant>));
  const role = CRM_ROLES.find((r) => r === scope?.role) ?? null;
  return {
    kind: "staff",
    userId: ctx.userId,
    role,
    scopeId: role ? (scope?.scope_id ?? null) : null,
  };
}

interface PartnerScope {
  enabled: boolean;
  partner_org_id: string | null;
  account_ids: string[];
  contact_ids: string[];
  opportunity_ids: string[];
}

/**
 * A Partner user (CRM 1.7): the company CRM, limited to their partner
 * company's records. Null — no CRM tools — while Partners are off or they
 * belong to no partner company.
 */
async function authorizePartner(ctx: ModMcpContext): Promise<CrmGrant | null> {
  // Untyped: kit-side RPCs aren't in the CRM's generated types.
  const db = callerDb(ctx as ModMcpContext<CrmGrant>) as unknown as {
    rpc(
      fn: string,
      args?: object,
    ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
  const [scope, ids] = await Promise.all([
    db.rpc("mod_crm_partner_ensure_scope", {}),
    db.rpc("mod_crm_partner_scope", {}),
  ]);
  if (scope.error || ids.error) return null;
  const s = scope.data as { scope_id?: string } | null;
  const p = ids.data as PartnerScope | null;
  if (!s?.scope_id || !p?.enabled || !p.partner_org_id) return null;
  return {
    kind: "partner",
    userId: ctx.userId,
    role: "rep",
    scopeId: s.scope_id,
    accountIds: p.account_ids,
    contactIds: p.contact_ids,
    opportunityIds: p.opportunity_ids,
  };
}

/** The CRM tools for /mcp (manifest `server.mcp`). */
export const tools = [
  ...contextTools,
  ...recordTools,
  ...accountTools,
  ...activityTools,
  ...reportTools,
  ...adminTools,
];

export const mcp: ModMcpExtension = {
  // Partner users get the account-scoped tools, limited to their records.
  partners: true,
  instructions:
    "CRM tools (crm_*) work the company CRM as you, with your CRM role: find records with crm_search or crm_get_account (everything about one account), call crm_describe before writing custom fields, stages or statuses, refer to records and people by the ids returned, and read amounts in the CRM currency.",
  authorize,
  tools,
};
