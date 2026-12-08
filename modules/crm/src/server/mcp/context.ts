/**
 * Context and schema: who am I in the CRM, what does the CRM look like,
 * who can own records.
 */
import { z } from "zod";

import type { CrmObjectKey } from "../../registry";
import type { CrmAction, CrmRole } from "./authz";
import type { CrmCtx, CrmMeta } from "./shared";
import { LIST_VIEWS, SEARCH_COLUMNS } from "../../data/list-query";
import {
  ASSOC_OBJECTS,
  BULK_UPDATE_FIELDS,
  CRM_OBJECTS,
  IMPORTABLE_OBJECTS,
  recordHref,
} from "../../registry";
import { roleAllows } from "./authz";
import {
  callerDb,
  crmTool,
  fieldName,
  loadMembers,
  loadMeta,
  must,
  mustMaybe,
  OBJECT_KEYS,
  objectSchema,
  scopeOf,
} from "./shared";

interface CurrentScope {
  scope_id: string;
  org_id: string | null;
  personal: boolean;
  company: boolean;
  access: string;
  role: CrmRole | null;
  is_staff: boolean;
  currency: string;
  fiscal_year_start_month: number;
  quarterly_target: number | null;
  default_owner_id: string | null;
  visibility: Record<string, string> | null;
}

/** The caller's CRM, read-only (mod_crm_current_scope never creates one). */
export async function currentScope(
  db: ReturnType<typeof callerDb>,
): Promise<CurrentScope | null> {
  const { data, error } = await db.rpc("mod_crm_current_scope", {});
  if (error) throw new Error(error.message);
  return (data ?? null) as CurrentScope | null;
}

/**
 * What a role may do with an object's records, own and others'. Mirrors
 * mod_crm_can (001) — the database decides; this is for explaining.
 */
export function permissionsFor(
  role: CrmRole,
  visibility: string,
): Record<"read" | "create" | "edit" | "delete", "all" | "own" | "none"> {
  if (role === "admin" || role === "manager")
    return { read: "all", create: "all", edit: "all", delete: "all" };
  const read = visibility === "private" ? "own" : "all";
  if (role === "read_only")
    return { read, create: "none", edit: "none", delete: "none" };
  return {
    read,
    create: "all",
    edit: visibility === "public_rw" ? "all" : "own",
    delete: "own",
  };
}

const whoami = crmTool({
  name: "crm_whoami",
  title: "Who am I in the CRM",
  description:
    "Your CRM identity: user id, CRM role (admin, manager, rep or read_only), " +
    "which CRM you work in, its currency, and what you may do with each " +
    "object's records (all, own or none). Call it first when unsure what you can change.",
  readOnly: true,
  idempotent: true,
  access: { object: "workspace", action: "read", account_scoped: true },
  // Offered even before the caller has a CRM, to explain how to get one.
  visible: (grant) => !!grant,
  inputSchema: {},
  run: async (_args, ctx) => {
    const scope = await currentScope(callerDb(ctx)).catch(() => null);
    if (!scope?.role) {
      return {
        user_id: ctx.userId,
        has_crm: false,
        message:
          "You have no CRM role here. Staff work in the company CRM, which the first staff member creates by opening /a/crm in the app.",
      };
    }
    const role = scope.role;
    const vis = scope.visibility ?? {};
    const can = Object.fromEntries(
      OBJECT_KEYS.map((o) => [o, permissionsFor(role, vis[o] ?? "public_rw")]),
    );
    const actions: CrmAction[] = ["read", "create", "write", "delete", "admin"];
    return {
      user_id: ctx.userId,
      kind: ctx.grant.kind,
      has_crm: true,
      role: scope.role,
      allowed_actions: actions.filter((a) => roleAllows(scope.role, a)),
      crm: {
        scope_id: scope.scope_id,
        company: scope.company,
        personal: scope.personal,
        access: scope.access,
        currency: scope.currency,
        fiscal_year_start_month: scope.fiscal_year_start_month,
        quarterly_target: scope.quarterly_target,
        default_owner_id: scope.default_owner_id,
      },
      can,
      home_url: `${ctx.origin.replace(/\/$/, "")}/a/crm`,
    };
  },
});

function describeObject(
  ctx: CrmCtx,
  meta: CrmMeta,
  object: CrmObjectKey,
  vis: Record<string, string>,
) {
  const def = CRM_OBJECTS[object];
  const fields = meta.fields(object).map((f) => {
    const out: Record<string, unknown> = {
      name: f.custom
        ? `custom_fields.${f.column}`
        : fieldName(object, f.column),
      label: f.label,
      type: f.type,
    };
    if (f.required) out.required = true;
    if (f.readOnly) out.read_only = true;
    if (f.custom) out.custom = true;
    if (f.lookup) out.lookup = f.lookup;
    if (f.maxLength) out.max_length = f.maxLength;
    if (f.helpText) out.help = f.helpText;
    if (f.picklistField) {
      const values = meta.values(object, f.picklistField);
      if (values.length) out.values = values.map((v) => v.value);
    } else if (f.options?.length) out.values = [...f.options];
    return out;
  });
  const result: Record<string, unknown> = {
    object,
    label: def.label,
    plural: def.plural,
    title_field: def.titleField,
    url_pattern: `${ctx.origin.replace(/\/$/, "")}${recordHref(object, "<id>")}`,
    owned: def.owned,
    visibility: vis[object] ?? "public_rw",
    views: LIST_VIEWS[object].map((v) => ({ id: v.id, label: v.label })),
    search_columns: SEARCH_COLUMNS[object],
    bulk_editable: BULK_UPDATE_FIELDS[object] ?? [],
    importable: IMPORTABLE_OBJECTS.includes(object),
    fields,
  };
  if (object === "opportunity") {
    result.stages = meta.values("opportunity", "stage_name").map((v) => ({
      value: v.value,
      label: v.label,
      pipeline_id: v.pipeline_id,
      probability: v.probability,
      forecast_category: v.forecast_category,
      is_closed: v.is_closed,
      is_won: v.is_won,
    }));
  }
  if (object === "lead") {
    result.statuses = meta.values("lead", "status").map((v) => ({
      value: v.value,
      is_converted: v.is_converted,
    }));
  }
  if (object === "case" || object === "task") {
    result.statuses = meta.values(object, "status").map((v) => ({
      value: v.value,
      is_closed: v.is_closed,
    }));
  }
  if (ASSOC_OBJECTS.includes(object)) {
    result.association_labels = Object.fromEntries(
      ASSOC_OBJECTS.map((other) => {
        const labels = [
          ...meta.values("association", `${object}:${other}`),
          ...meta.values("association", `${other}:${object}`),
        ]
          .map((p) => p.value)
          .filter((v, i, a) => a.indexOf(v) === i);
        return [other, labels.length ? labels : ["Related"]];
      }),
    );
  }
  return result;
}

const describe = crmTool({
  name: "crm_describe",
  title: "Describe the CRM's objects and fields",
  description:
    "The CRM's schema: for each object its fields (standard and custom, with " +
    "type, required, lookups and allowed picklist values), list views, " +
    "opportunity pipelines and stages (probability, won, closed), lead/case/" +
    "task statuses, association labels, bulk-editable fields and record " +
    "visibility. Call it before writing custom fields, picklist values or " +
    "stages. Custom fields are written as `custom_fields: { Api_Name__c: value }`.",
  readOnly: true,
  idempotent: true,
  access: { object: "any", action: "read", account_scoped: true },
  inputSchema: {
    objects: z
      .array(objectSchema)
      .max(8)
      .optional()
      .describe("Only these objects (default: all eight)."),
  },
  run: async (args, ctx) => {
    const scope = scopeOf(ctx);
    const db = callerDb(ctx);
    const [meta, pipelines, settings] = await Promise.all([
      loadMeta(ctx),
      must(
        ctx,
        db
          .from("mod_crm_pipelines")
          .select("id, object, name, is_default, sort_order")
          .eq("scope_id", scope)
          .order("sort_order"),
        "read pipelines",
      ),
      mustMaybe(
        ctx,
        db
          .from("mod_crm_settings")
          .select("currency_iso_code, visibility, fiscal_year_start_month")
          .eq("scope_id", scope)
          .maybeSingle(),
        "read CRM settings",
      ),
    ]);
    const vis = (settings?.visibility ?? {}) as Record<string, string>;
    const objects = (
      args.objects?.length ? args.objects : [...OBJECT_KEYS]
    ).filter((o) => ctx.grant.kind === "staff" || o !== "lead");
    return {
      currency: settings?.currency_iso_code ?? "USD",
      fiscal_year_start_month: settings?.fiscal_year_start_month ?? 1,
      pipelines,
      filter_operators: [
        "eq",
        "neq",
        "in",
        "ilike",
        "gt",
        "gte",
        "lt",
        "lte",
        "is_null",
        "not_null",
      ],
      objects: objects.map((o) => describeObject(ctx, meta, o, vis)),
    };
  },
});

const listMembers = crmTool({
  name: "crm_list_members",
  title: "List CRM members",
  description:
    "The CRM's members with their CRM role — the people who can own records. " +
    "Use a member's user_id (or email) as an owner in other tools.",
  readOnly: true,
  idempotent: true,
  access: { object: "workspace", action: "read", account_scoped: false },
  inputSchema: {
    query: z
      .string()
      .max(100)
      .optional()
      .describe("Only members whose name or email contains this."),
  },
  run: async (args, ctx) => {
    const members = await loadMembers(ctx);
    const q = args.query?.trim().toLowerCase();
    const items = members
      .filter(
        (m) =>
          !q ||
          (m.display_name?.toLowerCase().includes(q) ?? false) ||
          m.email?.toLowerCase().includes(q),
      )
      .map((m) => ({
        user_id: m.user_id,
        name: m.display_name,
        email: m.email,
        role: m.role,
        workspace_role: m.workspace_role,
        role_override: m.role_override,
        you: m.user_id === ctx.userId,
      }));
    return { items, total: items.length };
  },
});

export const contextTools = [whoami, describe, listMembers];
