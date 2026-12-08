/**
 * Admin tools (CRM role `admin`; hidden from everyone else): picklists and
 * stages, custom fields, member roles, settings, import, data tools and the
 * audit log. The database enforces the same rule (012's restrictive
 * "role admin" policies and the definer functions' own checks).
 */
import { z } from "zod";

import { decodeCursor, pageOf, pageSize, toolError } from "@acme/mod-kit/mcp";

import type { MapTarget } from "../../data/import";
import type { Database } from "../../db/database.types";
import type { CrmObjectKey } from "../../registry";
import type { CrmCtx, Row } from "./shared";
import {
  autoMap,
  EXTERNAL_ID_TARGETS,
  OWNER_EMAIL_TARGET,
} from "../../data/import";
import { commitPlan, prepareImportPlan } from "../../data/import-commit";
import { afterCondition } from "../../data/list-query";
import {
  CRM_OBJECTS,
  CUSTOM_FIELD_OBJECTS,
  CUSTOM_FIELD_TYPES,
  IMPORTABLE_OBJECTS,
  PICKLIST_FIELDS,
  toApiName,
  VISIBILITY_LEVELS,
  VISIBILITY_OBJECTS,
} from "../../registry";
import {
  anyDb,
  callerDb,
  crmTool,
  dbError,
  loadMembers,
  loadMeta,
  memberLabel,
  must,
  mustMaybe,
  resolveMember,
  scopeOf,
} from "./shared";

const ADMIN = {
  object: "workspace",
  action: "admin",
  account_scoped: false,
} as const;

/* -------------------------------------------------------------------------- */
/* Picklists and stages                                                        */
/* -------------------------------------------------------------------------- */

async function picklistValues(ctx: CrmCtx, object: string, field: string) {
  return must(
    ctx,
    callerDb(ctx)
      .from("mod_crm_picklist_values")
      .select("*")
      .eq("scope_id", scopeOf(ctx))
      .eq("object", object)
      .eq("field", field)
      .order("sort_order"),
    "read the picklist",
  );
}

const managePicklist = crmTool({
  name: "crm_manage_picklist",
  title: "Manage a picklist or pipeline stages",
  description:
    "Add, edit (`update`: label, probability, forecast category, outcome, " +
    "closed/converted flags, tone), `deactivate`/`activate` or `reorder` the " +
    "values of a picklist — opportunity stages, lead/case/task statuses, " +
    "sources, types, priorities (crm_describe shows the current values). A " +
    "value's stored text can't change once created; rename it by changing " +
    "its label. Deactivated values stay on existing records but can't be chosen.",
  access: ADMIN,
  inputSchema: {
    action: z.enum(["add", "update", "deactivate", "activate", "reorder"]),
    object: z.enum(["account", "lead", "opportunity", "case", "task"]),
    field: z
      .string()
      .max(60)
      .describe(
        "e.g. stage_name, status, lead_source, type, industry, priority.",
      ),
    value: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .optional()
      .describe("The value to change (add: defaults to the label)."),
    label: z.string().trim().min(1).max(255).optional(),
    probability: z
      .number()
      .int()
      .min(0)
      .max(100)
      .optional()
      .describe("Stages only."),
    forecast_category: z
      .enum(["Pipeline", "Best Case", "Commit", "Omitted", "Closed"])
      .optional()
      .describe("Stages only."),
    outcome: z
      .enum(["open", "won", "lost"])
      .optional()
      .describe("Stages only: open, closed won or closed lost."),
    is_closed: z
      .boolean()
      .optional()
      .describe("Case statuses only: the case counts as closed."),
    is_converted: z
      .boolean()
      .optional()
      .describe("Lead statuses only: used when a lead is converted."),
    tone: z
      .string()
      .max(20)
      .optional()
      .describe("Badge colour, e.g. neutral, blue, green, amber, red."),
    order: z
      .array(z.string().max(255))
      .max(200)
      .optional()
      .describe("Reorder: values in their new order."),
  },
  run: async (args, ctx) => {
    const pl = PICKLIST_FIELDS.find(
      (p) => p.object === args.object && p.field === args.field,
    );
    if (!pl)
      toolError(
        `${args.object}.${args.field} isn't an editable picklist.`,
        `Picklists: ${PICKLIST_FIELDS.map((p) => `${p.object}.${p.field}`).join(", ")}.`,
      );
    const db = callerDb(ctx);
    const scope = scopeOf(ctx);
    const current = await picklistValues(ctx, pl.object, pl.field);
    const meta: Record<string, unknown> = {};
    if (pl.meta === "stage") {
      if (args.probability !== undefined) meta.probability = args.probability;
      if (args.forecast_category)
        meta.forecast_category = args.forecast_category;
      if (args.outcome) {
        meta.is_closed = args.outcome !== "open";
        meta.is_won = args.outcome === "won";
      }
    } else if (
      args.probability !== undefined ||
      args.forecast_category ||
      args.outcome
    )
      toolError(
        "probability, forecast_category and outcome apply to opportunity stages only.",
      );
    if (args.is_closed !== undefined) {
      if (pl.meta !== "closed")
        toolError(
          "is_closed applies to case statuses only (use outcome for stages).",
        );
      meta.is_closed = args.is_closed;
    }
    if (args.is_converted !== undefined) {
      if (pl.meta !== "status")
        toolError("is_converted applies to lead statuses only.");
      meta.is_converted = args.is_converted;
    }
    if (args.tone) meta.tone = args.tone;

    const find = (value: string | undefined) => {
      const row = current.find((v) => v.value === value);
      if (!row)
        toolError(
          `${pl.label} has no value "${value ?? ""}".`,
          `Values: ${current.map((v) => v.value).join(", ")}.`,
        );
      return row;
    };

    switch (args.action) {
      case "add": {
        const label = args.label ?? args.value;
        if (!label) toolError("`add` needs a label (or value).");
        const value = args.value ?? label;
        if (current.some((v) => v.value === value))
          toolError(
            `${pl.label} already has "${value}".`,
            "Use `update` or `activate` instead.",
          );
        await must(
          ctx,
          db
            .from("mod_crm_picklist_values")
            .insert({
              scope_id: scope,
              object: pl.object,
              field: pl.field,
              value,
              label,
              sort_order: Math.max(0, ...current.map((v) => v.sort_order)) + 1,
              pipeline_id:
                pl.meta === "stage" ? (current[0]?.pipeline_id ?? null) : null,
              ...meta,
            })
            .select("id"),
          "add the value",
        );
        break;
      }
      case "update": {
        const row = find(args.value);
        const patch = { ...(args.label ? { label: args.label } : {}), ...meta };
        if (!Object.keys(patch).length)
          toolError("Nothing to change.", "Pass label or the flags to set.");
        await must(
          ctx,
          db
            .from("mod_crm_picklist_values")
            .update(patch)
            .eq("id", row.id)
            .select("id"),
          "update the value",
        );
        break;
      }
      case "deactivate":
      case "activate": {
        const row = find(args.value);
        await must(
          ctx,
          db
            .from("mod_crm_picklist_values")
            .update({ is_active: args.action === "activate" })
            .eq("id", row.id)
            .select("id"),
          `${args.action} the value`,
        );
        break;
      }
      case "reorder": {
        if (!args.order?.length)
          toolError("`reorder` needs `order`: the values in their new order.");
        const listed = args.order.map((v) => find(v));
        const rest = current.filter((v) => !args.order?.includes(v.value));
        const all = [...listed, ...rest];
        for (const [i, row] of all.entries())
          if (row.sort_order !== i + 1)
            await must(
              ctx,
              db
                .from("mod_crm_picklist_values")
                .update({ sort_order: i + 1 })
                .eq("id", row.id)
                .select("id"),
              "reorder the values",
            );
        break;
      }
    }
    const after = await picklistValues(ctx, pl.object, pl.field);
    return {
      picklist: `${pl.object}.${pl.field}`,
      label: pl.label,
      values: after.map((v) => ({
        value: v.value,
        label: v.label,
        is_active: v.is_active,
        ...(pl.meta === "stage"
          ? {
              probability: v.probability,
              forecast_category: v.forecast_category,
              is_closed: v.is_closed,
              is_won: v.is_won,
            }
          : {}),
        ...(pl.meta === "closed" ? { is_closed: v.is_closed } : {}),
        ...(pl.meta === "status" ? { is_converted: v.is_converted } : {}),
      })),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Custom fields                                                               */
/* -------------------------------------------------------------------------- */

const FIELD_TYPE_VALUES = CUSTOM_FIELD_TYPES.map(([t]) => t) as [
  (typeof CUSTOM_FIELD_TYPES)[number][0],
  ...(typeof CUSTOM_FIELD_TYPES)[number][0][],
];

const manageCustomField = crmTool({
  name: "crm_manage_custom_field",
  title: "Manage custom fields",
  description:
    "`create` a custom field on an object (its API name comes from the label, " +
    'e.g. "Renewal Date" → Renewal_Date__c), `update` one, or ' +
    "`deactivate`/`activate` it (deactivated fields keep their data but leave " +
    "forms and lists). Records then take it in `custom_fields`.",
  access: ADMIN,
  inputSchema: {
    action: z.enum(["create", "update", "deactivate", "activate"]),
    object: z.enum(CUSTOM_FIELD_OBJECTS),
    api_name: z
      .string()
      .max(80)
      .optional()
      .describe("The field to change (update, deactivate, activate)."),
    label: z.string().trim().min(1).max(80).optional(),
    type: z.enum(FIELD_TYPE_VALUES).optional().describe("Default text."),
    required: z.boolean().optional(),
    help_text: z.string().max(500).optional(),
    section: z
      .string()
      .max(80)
      .optional()
      .describe('Form section (default "Additional Information").'),
    options: z
      .array(z.string().trim().min(1).max(255))
      .max(200)
      .optional()
      .describe("Picklist values (picklist types)."),
    show_in_list: z.boolean().optional(),
  },
  run: async (args, ctx) => {
    const db = callerDb(ctx);
    const scope = scopeOf(ctx);
    const meta = await loadMeta(ctx);
    const defs = meta.defs.filter((d) => d.object === args.object);
    const common = {
      ...(args.label ? { label: args.label } : {}),
      ...(args.required !== undefined ? { required: args.required } : {}),
      ...(args.help_text !== undefined
        ? { help_text: args.help_text || null }
        : {}),
      ...(args.section ? { section: args.section } : {}),
      ...(args.options ? { picklist_values: args.options } : {}),
      ...(args.show_in_list !== undefined
        ? { show_in_list: args.show_in_list }
        : {}),
    };
    let id: string;
    if (args.action === "create") {
      if (!args.label) toolError("`create` needs a label.");
      const apiName = toApiName(args.label);
      if (defs.some((d) => d.api_name === apiName))
        toolError(
          `${apiName} already exists on ${args.object}.`,
          "Use `update` or `activate`.",
        );
      const type = args.type ?? "text";
      if (
        (type === "picklist" || type === "multi_picklist") &&
        !args.options?.length
      )
        toolError("Picklist fields need `options`.");
      const row = await must(
        ctx,
        db
          .from("mod_crm_field_definitions")
          .insert({
            scope_id: scope,
            object: args.object,
            api_name: apiName,
            label: args.label,
            type,
            section: "Additional Information",
            sort_order: defs.length + 1,
            picklist_values: [],
            ...common,
          })
          .select("id")
          .single(),
        "create the custom field",
      );
      id = row.id;
    } else {
      const def = defs.find((d) => d.api_name === args.api_name);
      if (!def)
        toolError(
          `${args.object} has no custom field "${args.api_name ?? ""}".`,
          defs.length
            ? `Custom fields: ${defs.map((d) => d.api_name).join(", ")}.`
            : "It has none yet.",
        );
      id = def.id;
      const patch =
        args.action === "update"
          ? { ...common, ...(args.type ? { type: args.type } : {}) }
          : { is_active: args.action === "activate" };
      if (!Object.keys(patch).length) toolError("Nothing to change.");
      await must(
        ctx,
        db
          .from("mod_crm_field_definitions")
          .update(patch)
          .eq("id", id)
          .select("id"),
        `${args.action} the custom field`,
      );
    }
    const saved = await must(
      ctx,
      db.from("mod_crm_field_definitions").select("*").eq("id", id).single(),
      "read the custom field",
    );
    return {
      field: {
        object: saved.object,
        api_name: saved.api_name,
        label: saved.label,
        type: saved.type,
        required: saved.required,
        section: saved.section,
        options: saved.picklist_values,
        show_in_list: saved.show_in_list,
        is_active: saved.is_active,
        help_text: saved.help_text,
      },
      write_as: `custom_fields: { "${saved.api_name}": … }`,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Members and settings                                                        */
/* -------------------------------------------------------------------------- */

const setMemberRole = crmTool({
  name: "crm_set_member_role",
  title: "Set a member's CRM role",
  description:
    "Give a CRM member the role manager, rep or read_only, or `default` to " +
    "drop the override (staff in the company CRM default to admin). The " +
    "CRM's owner and workspace owners/admins always stay admin.",
  access: ADMIN,
  idempotent: true,
  inputSchema: {
    member: z
      .string()
      .min(1)
      .max(320)
      .describe("User id, email or name (crm_list_members)."),
    role: z.enum(["manager", "rep", "read_only", "default"]),
  },
  run: async (args, ctx) => {
    const members = await loadMembers(ctx);
    const member = resolveMember(ctx, members, args.member);
    await mustMaybe(
      ctx,
      callerDb(ctx).rpc("mod_crm_set_member", {
        _scope: scopeOf(ctx),
        _user: member.user_id,
        _role: args.role === "default" ? undefined : args.role,
      }),
      "change the member's role",
    );
    const after = (await loadMembers(ctx)).find(
      (m) => m.user_id === member.user_id,
    );
    return {
      member: {
        user_id: member.user_id,
        name: after ? memberLabel(after) : memberLabel(member),
        email: member.email,
        role: after?.role ?? null,
        role_override: after?.role_override ?? null,
      },
    };
  },
});

const updateSettings = crmTool({
  name: "crm_update_settings",
  title: "Update CRM settings",
  description:
    "Change the CRM's currency, fiscal year start month, quarterly target, " +
    "default owner, record visibility for reps (per object: public_rw, " +
    "public_ro or private) or retention days for sign-in history. Which CRM " +
    "receives product sign-ups is not changed here.",
  access: ADMIN,
  idempotent: true,
  inputSchema: {
    currency_iso_code: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional()
      .describe("e.g. USD, EUR."),
    fiscal_year_start_month: z.number().int().min(1).max(12).optional(),
    quarterly_target: z.number().min(0).max(1e15).nullable().optional(),
    default_owner: z
      .string()
      .max(320)
      .optional()
      .describe('"me", a user id or an email.'),
    visibility: z
      .partialRecord(
        z.enum(VISIBILITY_OBJECTS),
        z.enum(
          VISIBILITY_LEVELS.map((v) => v.value) as [
            "public_rw",
            "public_ro",
            "private",
          ],
        ),
      )
      .optional()
      .describe('Per object, e.g. { "opportunity": "private" }.'),
    retention_days: z.number().int().min(1).max(3650).optional(),
  },
  run: async (args, ctx) => {
    const db = callerDb(ctx);
    const scope = scopeOf(ctx);
    const current = await must(
      ctx,
      db
        .from("mod_crm_settings")
        .select("visibility")
        .eq("scope_id", scope)
        .single(),
      "read the settings",
    );
    const patch: Database["public"]["Tables"]["mod_crm_settings"]["Update"] =
      {};
    if (args.currency_iso_code)
      patch.currency_iso_code = args.currency_iso_code;
    if (args.fiscal_year_start_month)
      patch.fiscal_year_start_month = args.fiscal_year_start_month;
    if (args.quarterly_target !== undefined)
      patch.quarterly_target = args.quarterly_target;
    if (args.retention_days) patch.retention_days = args.retention_days;
    if (args.default_owner)
      patch.default_owner_id = resolveMember(
        ctx,
        await loadMembers(ctx),
        args.default_owner,
      ).user_id;
    if (args.visibility)
      patch.visibility = {
        ...((current.visibility ?? {}) as Record<string, string>),
        ...args.visibility,
      };
    if (!Object.keys(patch).length) toolError("Nothing to change.");
    const rows = await must(
      ctx,
      db
        .from("mod_crm_settings")
        .update(patch)
        .eq("scope_id", scope)
        .select(
          "currency_iso_code, fiscal_year_start_month, quarterly_target, default_owner_id, visibility, retention_days",
        ),
      "update the settings",
    );
    if (!rows[0])
      toolError(
        "You can't change these settings.",
        "CRM settings need the admin role.",
      );
    return { settings: rows[0] };
  },
});

/* -------------------------------------------------------------------------- */
/* Import                                                                      */
/* -------------------------------------------------------------------------- */

const importTool = crmTool({
  name: "crm_import",
  title: "Import records",
  description:
    "Import up to 500 accounts, contacts, leads, opportunities or tasks from " +
    "rows of `{ column: value }` (CSV-style headers: Salesforce or HubSpot " +
    "export names, field labels or field names). Runs the same plan as the " +
    "import page: columns are mapped automatically (override with `mapping`), " +
    "values checked, lookups resolved by name or external id, existing " +
    "records matched, and every skipped row explained. Contacts and leads " +
    "whose email was deleted for privacy are skipped. `dry_run` (the default) " +
    "only returns the plan; set it false to write.",
  access: ADMIN,
  inputSchema: {
    object: z.enum(IMPORTABLE_OBJECTS as [CrmObjectKey, ...CrmObjectKey[]]),
    rows: z
      .array(
        z.record(
          z.string(),
          z.union([z.string(), z.number(), z.boolean(), z.null()]),
        ),
      )
      .min(1)
      .max(500),
    format: z.enum(["dream", "salesforce", "hubspot"]).default("dream"),
    mapping: z
      .record(z.string(), z.string().nullable())
      .optional()
      .describe(
        "Header → field name (or sf_id, hs_object_id, owner_email); null ignores the column.",
      ),
    match_by: z
      .enum(["external_id_then_key", "external_id", "none"])
      .default("external_id_then_key"),
    dry_run: z.boolean().default(true),
  },
  run: async (args, ctx) => {
    const object = args.object;
    const scope = scopeOf(ctx);
    const db = callerDb(ctx);
    const [meta, members] = await Promise.all([
      loadMeta(ctx),
      loadMembers(ctx),
    ]);
    const fields = meta.fields(object);
    const headers: string[] = [];
    for (const r of args.rows)
      for (const k of Object.keys(r)) if (!headers.includes(k)) headers.push(k);
    const rows = args.rows.map((r) =>
      headers.map((h) => {
        const v = r[h];
        return v === null || v === undefined ? "" : String(v);
      }),
    );
    const targets = new Set<string>([
      ...fields
        .filter((f) => !f.readOnly || f.column === "owner_id")
        .map((f) => f.column),
      ...EXTERNAL_ID_TARGETS,
      OWNER_EMAIL_TARGET,
    ]);
    const mapping: Record<string, MapTarget> = autoMap(
      headers,
      fields,
      args.format,
    );
    for (const [h, t] of Object.entries(args.mapping ?? {})) {
      if (!headers.includes(h))
        toolError(`mapping names a column "${h}" that no row has.`);
      if (t !== null && !targets.has(t))
        toolError(
          `Can't map "${h}" to "${t}".`,
          `Targets: ${[...targets].join(", ")}.`,
        );
      mapping[h] = t;
    }
    const plan = await prepareImportPlan(db, {
      object,
      scope,
      headers,
      rows,
      mapping,
      fields,
      picklistValues: (pf) => meta.values(object, pf).map((v) => v.value),
      members,
      matchBy: args.match_by,
      defaultOwnerId: ctx.userId,
    });

    // People deleted for privacy (mod_crm_tombstones) aren't re-created.
    if ((object === "contact" || object === "lead") && plan.create.length) {
      const emails = [
        ...new Set(
          plan.create
            .map((p) =>
              typeof p.values.email === "string"
                ? p.values.email.toLowerCase()
                : null,
            )
            .filter((e): e is string => !!e),
        ),
      ];
      const gone = new Set<string>();
      for (let i = 0; i < emails.length; i += 200) {
        const batch = await must(
          ctx,
          db
            .from("mod_crm_tombstones")
            .select("email")
            .eq("scope_id", scope)
            .in("email", emails.slice(i, i + 200)),
          "check deleted people",
        );
        for (const t of batch) if (t.email) gone.add(t.email.toLowerCase());
      }
      if (gone.size) {
        plan.create = plan.create.filter((p) => {
          const e =
            typeof p.values.email === "string"
              ? p.values.email.toLowerCase()
              : null;
          if (!e || !gone.has(e)) return true;
          plan.skipped.push({
            row: p.row,
            title: p.title,
            reason: `${e} was deleted from the CRM for privacy; it isn't re-created.`,
          });
          return false;
        });
        plan.skipped.sort((a, b) => a.row - b.row);
      }
    }

    const summary = {
      object,
      mapping,
      unmapped: headers.filter((h) => !mapping[h]),
      to_create: plan.create.length,
      to_update: plan.update.length,
      skipped: plan.skipped.length,
      skipped_rows: plan.skipped.slice(0, 50),
      unknown_values: plan.unknownValues.slice(0, 50),
    };
    if (args.dry_run)
      return {
        dry_run: true,
        ...summary,
        sample: [...plan.create, ...plan.update]
          .sort((a, b) => a.row - b.row)
          .slice(0, 10)
          .map((p) => ({
            row: p.row,
            action: p.action,
            title: p.title,
            id: p.id,
            values: p.values,
            custom_fields: p.custom,
          })),
        hint: "Check the mapping and skipped rows, then call again with dry_run: false to write.",
      };
    const result = await commitPlan(db, object, scope, plan);
    return {
      dry_run: false,
      ...summary,
      created: result.created,
      updated: result.updated,
      failed: result.failed.slice(0, 50),
      list_url: `${ctx.origin.replace(/\/$/, "")}/a/crm/${CRM_OBJECTS[object].slug}`,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Data tools and audit log                                                    */
/* -------------------------------------------------------------------------- */

const dataAction = crmTool({
  name: "crm_data_action",
  title: "CRM data tools",
  description:
    "Settings → Data actions: `load_sample` (demo accounts, contacts, deals), " +
    "`remove_sample` (deletes the sample records), `backfill_signups` (copy " +
    "existing product users and workspaces into the company CRM), " +
    "`refresh_billing` (roll subscriptions up to contacts and accounts), " +
    "`apply_retention` (purge old sign-in history and empty the Recycle Bin " +
    "of records deleted over 30 days ago). WARNING: remove_sample and " +
    "apply_retention delete data for good.",
  destructive: true,
  access: ADMIN,
  inputSchema: {
    action: z.enum([
      "load_sample",
      "remove_sample",
      "backfill_signups",
      "refresh_billing",
      "apply_retention",
    ]),
  },
  run: async (args, ctx) => {
    const db = callerDb(ctx);
    const scope = scopeOf(ctx);
    const call = async () => {
      switch (args.action) {
        case "load_sample":
          return db.rpc("mod_crm_load_sample_data", { _scope: scope });
        case "remove_sample":
          return db.rpc("mod_crm_remove_sample_data", { _scope: scope });
        case "backfill_signups":
          return db.rpc("mod_crm_backfill_signups");
        case "refresh_billing":
          return db.rpc("mod_crm_refresh_billing", { _scope: scope });
        case "apply_retention":
          return db.rpc("mod_crm_purge", { _scope: scope });
      }
    };
    const { data, error } = await call();
    if (error) dbError(ctx, error, args.action.replace(/_/g, " "));
    return { action: args.action, done: true, result: data ?? null };
  },
});

const auditLog = crmTool({
  name: "crm_audit_log",
  title: "Read the CRM audit log",
  description:
    "Who did what in the CRM, newest first: bulk edits, owner changes, " +
    "imports, merges, member and settings changes, privacy deletes, data tools.",
  readOnly: true,
  idempotent: true,
  access: { object: "workspace", action: "admin", account_scoped: false },
  inputSchema: {
    action: z
      .string()
      .max(80)
      .optional()
      .describe("Only this action, e.g. bulk.edit, import, record.merge."),
    object: z.string().max(40).optional(),
    limit: z.number().int().min(1).max(100).optional(),
    after: z.string().max(2000).optional(),
  },
  run: async (args, ctx) => {
    const limit = pageSize(args.limit);
    const cursor = args.after ? decodeCursor(args.after) : null;
    let q = anyDb(ctx)
      .from("mod_crm_audit_log")
      .select("id, created_at, actor_id, action, object, record_id, details")
      .eq("scope_id", scopeOf(ctx));
    if (args.action) q = q.eq("action", args.action);
    if (args.object) q = q.eq("object", args.object);
    if (cursor)
      q = q.or(afterCondition("created_at", false, cursor.v[0], cursor.id));
    const [rows, members] = await Promise.all([
      must(
        ctx,
        q
          .order("created_at", { ascending: false })
          .order("id")
          .limit(limit + 1),
        "read the audit log",
      ) as Promise<unknown> as Promise<Row[]>,
      loadMembers(ctx),
    ]);
    const names = new Map(members.map((m) => [m.user_id, memberLabel(m)]));
    const page = pageOf(rows, limit, (r) => ({
      v: [String(r.created_at)],
      id: r.id,
    }));
    return {
      items: page.items.map((r) => ({
        ...r,
        actor:
          typeof r.actor_id === "string"
            ? (names.get(r.actor_id) ?? r.actor_id)
            : "system",
      })),
      next_cursor: page.next_cursor,
    };
  },
});

export const adminTools = [
  managePicklist,
  manageCustomField,
  setMemberRole,
  updateSettings,
  importTool,
  dataAction,
  auditLog,
];
