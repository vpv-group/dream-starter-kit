/**
 * Generic record tools over the eight CRM objects (HubSpot / Attio / SF
 * shaped): search, list with filters and views, get by ids, create, update,
 * upsert, delete, the Recycle Bin, bulk edits, owner changes, lead
 * conversion, merge and associations. Every call runs as the caller.
 */
import { z } from "zod";

import {
  decodeCursor,
  escapeLike,
  pageOf,
  pageSize,
  toolError,
} from "@acme/mod-kit/mcp";

import type { ListFilter } from "../../data/list-query";
import type { CrmObjectKey, FieldDef } from "../../registry";
import type { CrmCtx, CrmMeta, Row } from "./shared";
import {
  afterCondition,
  filterCondition,
  LIST_VIEWS,
  sanitizeSearch,
  SEARCH_COLUMNS,
  treeAnd,
  treeOr,
  treeValue,
} from "../../data/list-query";
import {
  ASSOC_OBJECTS,
  BULK_UPDATE_FIELDS,
  CRM_OBJECTS,
  META_COLUMNS,
} from "../../registry";
import { buildRecordSchema } from "../../validators/record";
import { limitToGrant } from "./authz";
import {
  anyDb,
  callerDb,
  columnOf,
  crmTool,
  dbError,
  idSchema,
  loadMembers,
  loadMeta,
  must,
  mustMaybe,
  OBJECT_KEYS,
  objectSchema,
  refOf,
  requireObject,
  resolveMember,
  scopeOf,
  shapeRecord,
  titlesFor,
  todayUtc,
} from "./shared";

/* -------------------------------------------------------------------------- */
/* Fields                                                                      */
/* -------------------------------------------------------------------------- */

const HIDDEN_FILTER_COLUMNS = new Set([
  "scope_id",
  "org_id",
  "user_id",
  "custom_fields",
  "sync_locked_fields",
]);

/** Extra writable columns that aren't form fields. */
const EXTRA_WRITABLE: Partial<Record<CrmObjectKey, string[]>> = {
  opportunity: ["pipeline_id"],
};

/** Why a column can't be written, for the error message. */
function systemReason(column: string): string | null {
  if (["id", "scope_id", "org_id", "user_id"].includes(column))
    return "identifies the record and its CRM";
  if (["created_at", "created_by", "updated_at", "updated_by"].includes(column))
    return "is stamped by the CRM";
  if (column === "deleted_at")
    return "is the Recycle Bin; use crm_delete_records or crm_recycle_bin";
  if (column.startsWith("linked_") || column.startsWith("billing_"))
    return "is kept in step with the product by the sign-up sync";
  if (column.startsWith("converted_") || column === "is_converted")
    return "is set by lead conversion; use crm_convert_lead";
  if (column === "custom_fields")
    return "is written through the separate `custom_fields` argument";
  return null;
}

/** A filter/sort field name → the column PostgREST understands. */
function filterColumn(
  object: CrmObjectKey,
  fields: readonly FieldDef[],
  name: string,
): string {
  name = columnOf(object, name);
  if (name.startsWith("custom_fields.")) {
    const api = name.slice("custom_fields.".length);
    if (fields.some((f) => f.custom && f.column === api))
      return `custom_fields->>${api}`;
    toolError(
      `${CRM_OBJECTS[object].label} has no custom field ${api}.`,
      "crm_describe lists the custom fields.",
    );
  }
  if (
    fields.some((f) => !f.custom && f.column === name) ||
    ((META_COLUMNS as readonly string[]).includes(name) &&
      !HIDDEN_FILTER_COLUMNS.has(name))
  )
    return name;
  return toolError(
    `${CRM_OBJECTS[object].label} has no field "${name}".`,
    `Fields: ${fields
      .filter((f) => !f.custom)
      .map((f) => f.column)
      .slice(0, 60)
      .join(", ")}. Custom fields are named custom_fields.<Api_Name__c>.`,
  );
}

function sortColumn(
  object: CrmObjectKey,
  fields: readonly FieldDef[],
  name: string,
): string {
  if (name.startsWith("custom_fields."))
    toolError("Sort by a standard field, not a custom field.");
  return filterColumn(object, fields, name);
}

interface Validated {
  columns: Record<string, unknown>;
  custom: Record<string, unknown>;
}

/**
 * Check values against the CRM's schema before writing: known, writable
 * fields; types and required fields (the record form's zod schema); and
 * picklist values. The database checks again (triggers, RLS).
 */
/** Column defaults the database applies (001), used on create when left out. */
const CREATE_DEFAULTS: Partial<Record<CrmObjectKey, Record<string, string>>> = {
  lead: { status: "New" },
  case: { status: "New" },
  task: { status: "Not Started", priority: "Normal" },
};

export function validateValues(
  object: CrmObjectKey,
  meta: CrmMeta,
  input: Record<string, unknown>,
  custom: Record<string, unknown>,
  opts: { partial: boolean },
): Validated {
  const fields = meta.fields(object);
  const values = { ...input };
  if (!opts.partial)
    for (const [column, fallback] of Object.entries(
      CREATE_DEFAULTS[object] ?? {},
    )) {
      if (
        values[column] !== undefined &&
        values[column] !== null &&
        values[column] !== ""
      )
        continue;
      if (Object.keys(values).some((k) => columnOf(object, k) === column))
        continue;
      const pf = fields.find((f) => f.column === column)?.picklistField;
      const active = pf ? meta.values(object, pf).map((v) => v.value) : [];
      values[column] =
        active.length === 0 || active.includes(fallback) ? fallback : active[0];
    }
  const std = new Map(
    fields.filter((f) => !f.custom).map((f) => [f.column, f]),
  );
  const cust = new Map(
    fields.filter((f) => f.custom).map((f) => [f.column, f]),
  );
  const extra = new Set(EXTRA_WRITABLE[object] ?? []);
  const problems: string[] = [];
  const columns: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) continue;
    const key = columnOf(object, name);
    const fd = std.get(key);
    const reason = systemReason(key);
    if (fd?.readOnly || (reason && !fd)) {
      problems.push(
        `${key} can't be set: it ${reason ?? "is set by the CRM"}.`,
      );
      continue;
    }
    if (!fd && !extra.has(key)) {
      if (key.endsWith("__c"))
        problems.push(`${key} is a custom field: put it in custom_fields.`);
      else problems.push(`Unknown field "${key}".`);
      continue;
    }
    columns[key] = value;
  }
  for (const [key, value] of Object.entries(custom)) {
    if (value === undefined) continue;
    if (!cust.has(key)) {
      problems.push(
        `Unknown custom field "${key}"${cust.size ? ` (custom fields: ${[...cust.keys()].join(", ")})` : " (this object has none)"}.`,
      );
      continue;
    }
  }
  if (problems.length)
    toolError(
      problems.join(" "),
      `Writable fields of ${CRM_OBJECTS[object].label}: ${fields
        .filter((f) => !f.readOnly && !f.custom)
        .map((f) => f.column)
        .join(", ")}. crm_describe has types and allowed values.`,
    );

  const schema = buildRecordSchema(fields, { partial: opts.partial });
  const check = schema.safeParse({ ...columns, ...custom });
  if (!check.success) {
    toolError(
      check.error.issues
        .map((i) => `${i.path.join(".") || "values"}: ${i.message}.`)
        .join(" "),
      "Fix those values (crm_describe lists each field's type) and try again.",
    );
  }

  // Picklists: the active values for this CRM (stages, statuses, sources…).
  const bad: string[] = [];
  for (const [key, value] of Object.entries({ ...columns, ...custom })) {
    const fd = std.get(key) ?? cust.get(key);
    if (!fd || (fd.type !== "picklist" && fd.type !== "multi_picklist"))
      continue;
    const allowed = fd.picklistField
      ? meta.values(object, fd.picklistField).map((v) => v.value)
      : (fd.options ?? []);
    if (allowed.length === 0 || value === null) continue;
    const given = Array.isArray(value) ? value : [value];
    for (const v of given)
      if (typeof v === "string" && !allowed.includes(v))
        bad.push(`${key} "${v}" isn't allowed (one of: ${allowed.join(", ")})`);
  }
  if (bad.length)
    toolError(
      `${bad.join("; ")}.`,
      "Use one of the listed values; an admin can add values with crm_manage_picklist.",
    );
  return { columns, custom };
}

/* -------------------------------------------------------------------------- */
/* Shared schemas                                                              */
/* -------------------------------------------------------------------------- */

const FILTER_OPS = [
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
] as const;

const scalar = z.union([z.string(), z.number(), z.boolean()]);

export const filterSchema = z.object({
  field: z
    .string()
    .min(1)
    .max(100)
    .describe(
      "A field name from crm_describe, or custom_fields.<Api_Name__c>.",
    ),
  op: z
    .enum(FILTER_OPS)
    .describe(
      "eq, neq, in (value is a list), ilike (pattern, % or * wildcards), gt, gte, lt, lte, is_null, not_null.",
    ),
  value: z.union([scalar, z.array(scalar).max(100)]).optional(),
});

const valuesSchema = z
  .record(z.string(), z.unknown())
  .describe(
    'Field values by field name (crm_describe), e.g. { "name": "Acme", "stage_name": "Qualify" }.',
  );
const customSchema = z
  .record(z.string(), z.unknown())
  .optional()
  .describe(
    'Custom field values by API name, e.g. { "Renewal_Date__c": "2027-01-31" }.',
  );

function toListFilter(
  object: CrmObjectKey,
  fields: readonly FieldDef[],
  f: z.infer<typeof filterSchema>,
): ListFilter {
  const column = filterColumn(object, fields, f.field);
  if (f.op !== "is_null" && f.op !== "not_null" && f.value === undefined)
    toolError(`Filter on ${f.field} with ${f.op} needs a value.`);
  if (f.op === "in" && !Array.isArray(f.value))
    toolError(`Filter on ${f.field} with "in" needs a list of values.`);
  const value = Array.isArray(f.value)
    ? f.value.map(String)
    : f.value === undefined
      ? undefined
      : String(f.value);
  return { column, op: f.op, value };
}

/* -------------------------------------------------------------------------- */
/* crm_search                                                                  */
/* -------------------------------------------------------------------------- */

const search = crmTool({
  name: "crm_search",
  title: "Search the CRM",
  description:
    "Find records by name, email, website, company or case number across " +
    "accounts, contacts, leads, opportunities and cases (best matches first). " +
    "Tasks, events and notes are searched by subject/title when you ask for " +
    "them in `objects`. Use it to turn a name into an id.",
  readOnly: true,
  idempotent: true,
  access: { object: "any", action: "read", account_scoped: true },
  inputSchema: {
    query: z.string().trim().min(2).max(100).describe("What to look for."),
    objects: z
      .array(objectSchema)
      .max(8)
      .optional()
      .describe(
        "Only these objects (default: account, contact, lead, opportunity, case).",
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe("At most this many results (default 20)."),
  },
  run: async (args, ctx) => {
    const scope = scopeOf(ctx);
    const limit = args.limit ?? 20;
    const wanted = new Set<CrmObjectKey>(
      (args.objects?.length
        ? args.objects
        : (["account", "contact", "lead", "opportunity", "case"] as const)
      ).filter((o) => ctx.grant.kind === "staff" || o !== "lead"),
    );
    const out: Record<string, unknown>[] = [];
    const rpcObjects = ["account", "contact", "lead", "opportunity", "case"];
    if ([...wanted].some((o) => rpcObjects.includes(o))) {
      const hits = await must(
        ctx,
        callerDb(ctx).rpc("mod_crm_search", {
          _scope: scope,
          _q: args.query,
          _limit: Math.min(10, limit),
        }),
        "search the CRM",
      );
      for (const h of hits) {
        const object = h.object as CrmObjectKey;
        if (!wanted.has(object)) continue;
        out.push({
          id: h.id,
          object,
          title: h.title,
          url: refOf(ctx, object, {
            id: h.id,
            [CRM_OBJECTS[object].titleField]: h.title,
          }).url,
          subtitle: h.subtitle || null,
          badge: h.badge,
        });
      }
    }
    for (const object of ["task", "event", "note"] as const) {
      if (!wanted.has(object)) continue;
      const def = CRM_OBJECTS[object];
      const term = `%${escapeLike(args.query)}%`;
      let q = anyDb(ctx)
        .from(def.table)
        .select(`id, ${def.titleField}, ${def.subtitleFields.join(", ")}`)
        .eq("scope_id", scope)
        .is("deleted_at", null)
        .ilike(def.titleField, term);
      q = limitToGrant(q, object, ctx.grant);
      const rows = (await must(
        ctx,
        q.order("updated_at", { ascending: false }).limit(Math.min(10, limit)),
        `search ${def.plural.toLowerCase()}`,
      )) as unknown as Row[];
      for (const r of rows)
        out.push({
          ...refOf(ctx, object, r),
          subtitle:
            def.subtitleFields
              .map((c) => r[c])
              .filter(Boolean)
              .join(" · ") || null,
        });
    }
    const items = out.slice(0, limit);
    return {
      items,
      ...(items.length === 0
        ? {
            hint: "Nothing matched. Try a shorter query, another spelling, or crm_list_records with filters.",
          }
        : {}),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* crm_list_records                                                            */
/* -------------------------------------------------------------------------- */

const listRecords = crmTool({
  name: "crm_list_records",
  title: "List CRM records",
  description:
    "List one object's records with filters, a saved list view, sort and " +
    "cursor paging. `filter_groups` are OR-ed; the filters inside a group are " +
    "AND-ed. `view` applies one of the object's list views (crm_describe → " +
    "views, e.g. opportunity `my_open`, task `overdue`). Pass `next_cursor` " +
    "back as `after` for the next page. Amounts are in the CRM currency.",
  readOnly: true,
  idempotent: true,
  access: { object: "any", action: "read", account_scoped: true },
  inputSchema: {
    object: objectSchema,
    view: z
      .string()
      .max(40)
      .optional()
      .describe("A list view id from crm_describe."),
    filter_groups: z
      .array(z.object({ filters: z.array(filterSchema).min(1).max(10) }))
      .max(5)
      .optional(),
    query: z
      .string()
      .max(100)
      .optional()
      .describe("Free text matched against the object's search columns."),
    owner: z
      .string()
      .max(200)
      .optional()
      .describe(
        'Only records owned by this member: "me", a user id or an email.',
      ),
    account_id: idSchema
      .optional()
      .describe(
        "Only records of this account (contacts, opportunities, cases, tasks, events, notes; for accounts: its child accounts).",
      ),
    sort: z
      .object({
        field: z.string().max(100),
        direction: z.enum(["asc", "desc"]).default("asc"),
      })
      .optional()
      .describe("Default: the view's sort, else by title."),
    fields: z
      .array(z.string().max(100))
      .max(60)
      .optional()
      .describe(
        'Fields to return (default: the list columns). ["*"] returns every field.',
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe("Page size (default 25, max 100)."),
    after: z
      .string()
      .max(2000)
      .optional()
      .describe("The previous page's next_cursor."),
  },
  run: async (args, ctx) => {
    const object = args.object;
    requireObject(ctx, object);
    const scope = scopeOf(ctx);
    const def = CRM_OBJECTS[object];
    const meta = await loadMeta(ctx);
    const fields = meta.fields(object);

    const view = args.view
      ? LIST_VIEWS[object].find((v) => v.id === args.view)
      : undefined;
    if (args.view && !view)
      toolError(
        `${def.label} has no list view "${args.view}".`,
        `Views: ${LIST_VIEWS[object].map((v) => `${v.id} (${v.label})`).join(", ")}.`,
      );

    const sort = args.sort
      ? {
          column: sortColumn(object, fields, args.sort.field),
          asc: args.sort.direction !== "desc",
        }
      : (view?.sort ?? { column: def.titleField, asc: true });

    const limit = pageSize(args.limit);
    const cursor = args.after ? decodeCursor(args.after) : null;
    if (cursor && (cursor.v[0] !== sort.column || cursor.v[1] !== sort.asc))
      toolError(
        "That cursor belongs to a list with another sort.",
        "Repeat the same arguments as the previous page, or leave `after` out to start again.",
      );

    // Columns.
    const always = ["id", def.titleField, sort.column, "owner_id"];
    if (object === "case") always.push("case_number");
    let columns: string[];
    if (args.fields?.includes("*")) columns = ["*"];
    else if (args.fields?.length) {
      columns = [
        ...new Set([
          ...always,
          ...args.fields.map((f) =>
            f === "custom_fields" || f.startsWith("custom_fields.")
              ? "custom_fields"
              : filterColumn(object, fields, f),
          ),
        ]),
      ];
    } else {
      columns = [
        ...new Set([
          ...always,
          ...def.subtitleFields,
          ...def.fields.filter((f) => f.listColumn).map((f) => f.column),
          "updated_at",
          "custom_fields",
        ]),
      ];
    }

    // Conditions, all AND-ed into one logic tree.
    const today = todayUtc();
    const parts: string[] = [];
    for (const f of view?.filters({ userId: ctx.userId, today }) ?? [])
      parts.push(filterCondition(f));
    if (args.filter_groups?.length)
      parts.push(
        treeOr(
          args.filter_groups.map((g) =>
            treeAnd(
              g.filters.map((f) =>
                filterCondition(toListFilter(object, fields, f)),
              ),
            ),
          ),
        ),
      );
    const q = sanitizeSearch(args.query ?? "");
    if (q)
      parts.push(
        treeOr(SEARCH_COLUMNS[object].map((c) => `${c}.ilike.*${q}*`)),
      );
    if (args.owner) {
      const owner = resolveMember(ctx, await loadMembers(ctx), args.owner);
      parts.push(`owner_id.eq.${owner.user_id}`);
    }
    if (args.account_id) {
      if (object === "lead")
        toolError(
          "Leads don't belong to accounts.",
          "Filter leads by company instead.",
        );
      parts.push(
        object === "account"
          ? `parent_id.eq.${args.account_id}`
          : `account_id.eq.${args.account_id}`,
      );
    }
    if (cursor)
      parts.push(afterCondition(sort.column, sort.asc, cursor.v[2], cursor.id));

    let query = anyDb(ctx)
      .from(def.table)
      .select(columns.join(", "))
      .eq("scope_id", scope)
      .is("deleted_at", null);
    if (view?.recent) {
      const recent = await must(
        ctx,
        callerDb(ctx)
          .from("mod_crm_recent_items")
          .select("record_id")
          .eq("scope_id", scope)
          .eq("object", object)
          .order("viewed_at", { ascending: false })
          .limit(200),
        "read recently viewed records",
      );
      query = query.in(
        "id",
        recent.length
          ? recent.map((r) => r.record_id)
          : ["00000000-0000-0000-0000-000000000000"],
      );
    }
    if (parts.length) query = query.or(treeAnd(parts));
    query = limitToGrant(query, object, ctx.grant);
    const rows = (await must(
      ctx,
      query
        .order(sort.column, { ascending: sort.asc, nullsFirst: false })
        .order("id")
        .limit(limit + 1),
      `list ${def.plural.toLowerCase()}`,
    )) as unknown as Row[];
    const page = pageOf(rows, limit, (r) => ({
      v: [
        sort.column,
        sort.asc,
        (r[sort.column] ?? null) as string | number | boolean | null,
      ],
      id: r.id,
    }));
    return {
      object,
      view: view ? { id: view.id, label: view.label } : null,
      sort: { field: sort.column, direction: sort.asc ? "asc" : "desc" },
      items: page.items.map((r) => shapeRecord(ctx, object, r)),
      next_cursor: page.next_cursor,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* crm_get_records                                                             */
/* -------------------------------------------------------------------------- */

/** Children shown on a record page, by parent object. */
const RELATED: Partial<
  Record<
    CrmObjectKey,
    { name: string; object: CrmObjectKey; column: string; open?: boolean }[]
  >
> = {
  account: [
    { name: "contacts", object: "contact", column: "account_id" },
    { name: "opportunities", object: "opportunity", column: "account_id" },
    { name: "cases", object: "case", column: "account_id" },
    { name: "open_tasks", object: "task", column: "account_id", open: true },
  ],
  contact: [
    { name: "opportunities", object: "opportunity", column: "contact_id" },
    { name: "cases", object: "case", column: "contact_id" },
    { name: "open_tasks", object: "task", column: "contact_id", open: true },
  ],
  lead: [{ name: "open_tasks", object: "task", column: "lead_id", open: true }],
  opportunity: [
    { name: "cases", object: "case", column: "opportunity_id" },
    {
      name: "open_tasks",
      object: "task",
      column: "opportunity_id",
      open: true,
    },
  ],
};

const getRecords = crmTool({
  name: "crm_get_records",
  title: "Get CRM records by id",
  description:
    "Read up to 50 records of one object by id, with every field and custom " +
    "field. `include` adds associations, related records (contacts, " +
    "opportunities, cases, open tasks; case comments for cases), the activity " +
    "timeline and field history.",
  readOnly: true,
  idempotent: true,
  access: { object: "any", action: "read", account_scoped: true },
  inputSchema: {
    object: objectSchema,
    ids: z.array(idSchema).min(1).max(50),
    include: z
      .array(z.enum(["associations", "related", "timeline", "field_history"]))
      .max(4)
      .optional(),
  },
  run: async (args, ctx) => {
    const object = args.object;
    requireObject(ctx, object);
    const def = CRM_OBJECTS[object];
    const include = new Set(args.include ?? []);
    const ids = [...new Set(args.ids)];
    let q = anyDb(ctx).from(def.table).select("*").in("id", ids);
    q = limitToGrant(q, object, ctx.grant);
    const rows = (await must(
      ctx,
      q,
      `read ${def.plural.toLowerCase()}`,
    )) as unknown as Row[];
    const found = new Set(rows.map((r) => r.id));
    const items: Record<string, unknown>[] = [];

    for (const row of rows) {
      const item = shapeRecord(ctx, object, row);
      if (row.deleted_at) item.in_recycle_bin = true;

      if (include.has("related")) {
        const related: Record<string, unknown> = {};
        for (const rel of RELATED[object] ?? []) {
          const rdef = CRM_OBJECTS[rel.object];
          let rq = anyDb(ctx)
            .from(rdef.table)
            .select(
              `id, ${rdef.titleField}, ${rdef.subtitleFields.join(", ")}${rel.object === "case" ? ", case_number, status" : ""}`,
              { count: "exact" },
            )
            .eq(rel.column, row.id)
            .is("deleted_at", null);
          if (rel.open) rq = rq.eq("is_closed", false);
          const { data, error, count } = await rq
            .order("updated_at", { ascending: false })
            .limit(10);
          if (error)
            dbError(ctx, error, `read related ${rdef.plural.toLowerCase()}`);
          related[rel.name] = {
            total: count ?? 0,
            items: (data as unknown as Row[]).map((r) =>
              shapeRecord(ctx, rel.object, r),
            ),
          };
        }
        if (object === "case") {
          related.comments = await must(
            ctx,
            callerDb(ctx)
              .from("mod_crm_case_comments")
              .select(
                "id, comment_body, is_published, origin, created_by, created_at",
              )
              .eq("case_id", row.id)
              .is("deleted_at", null)
              .order("created_at", { ascending: false })
              .limit(20),
            "read case comments",
          );
        }
        item.related = related;
      }

      if (include.has("timeline")) {
        item.timeline = await must(
          ctx,
          callerDb(ctx).rpc("mod_crm_timeline", {
            _object: object,
            _id: row.id,
            _limit: 20,
          }),
          "read the timeline",
        );
      }
      if (include.has("field_history")) {
        item.field_history = await must(
          ctx,
          callerDb(ctx)
            .from("mod_crm_field_history")
            .select("field, old_value, new_value, changed_by, changed_at")
            .eq("object", object)
            .eq("record_id", row.id)
            .order("changed_at", { ascending: false })
            .limit(20),
          "read field history",
        );
      }
      items.push(item);
    }

    if (
      include.has("associations") &&
      ASSOC_OBJECTS.includes(object) &&
      rows.length
    ) {
      const list = rows.map((r) => r.id).join(",");
      let aq = callerDb(ctx)
        .from("mod_crm_associations")
        .select("id, from_object, from_id, to_object, to_id, label, is_primary")
        .or(
          `and(from_object.eq.${object},from_id.in.(${list})),and(to_object.eq.${object},to_id.in.(${list}))`,
        );
      aq = limitToGrant(aq, "association", ctx.grant);
      const assocs = await must(ctx, aq, "read associations");
      // Titles for the far ends, one query per object.
      const byObject = new Map<CrmObjectKey, string[]>();
      const ends = assocs.map((a) => {
        const forward = a.from_object === object && found.has(a.from_id);
        const other = {
          object: (forward ? a.to_object : a.from_object) as CrmObjectKey,
          id: forward ? a.to_id : a.from_id,
          self: forward ? a.from_id : a.to_id,
        };
        byObject.set(other.object, [
          ...(byObject.get(other.object) ?? []),
          other.id,
        ]);
        return { a, other };
      });
      const titles = new Map<string, Row>();
      for (const [o, oids] of byObject)
        for (const [id, r] of await titlesFor(ctx, o, oids))
          titles.set(`${o}:${id}`, r);
      for (const item of items) {
        item.associations = ends
          .filter((e) => e.other.self === item.id)
          .map((e) => {
            const r = titles.get(`${e.other.object}:${e.other.id}`);
            return {
              association_id: e.a.id,
              label: e.a.label,
              is_primary: e.a.is_primary,
              record: r
                ? refOf(ctx, e.other.object, r)
                : {
                    id: e.other.id,
                    object: e.other.object,
                    title: null,
                    url: null,
                  },
            };
          });
      }
    }

    const missing = ids.filter((id) => !found.has(id));
    return {
      object,
      items,
      ...(missing.length
        ? {
            not_found: missing,
            hint: "Those ids aren't records of this object that you can see. Check the object, or find them with crm_search.",
          }
        : {}),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Create, update, upsert                                                      */
/* -------------------------------------------------------------------------- */

const associationInput = z.object({
  object: z.enum(["account", "contact", "lead", "opportunity"]),
  id: idSchema,
  label: z
    .string()
    .max(80)
    .optional()
    .describe('Association label (default "Related").'),
});

async function insertRecord(
  ctx: CrmCtx,
  object: CrmObjectKey,
  v: Validated,
): Promise<Row> {
  const def = CRM_OBJECTS[object];
  const row: Record<string, unknown> = { ...v.columns, scope_id: scopeOf(ctx) };
  if (Object.keys(v.custom).length) row.custom_fields = v.custom;
  return await must(
    ctx,
    anyDb(ctx).from(def.table).insert(row).select("*").single(),
    `create the ${def.label.toLowerCase()}`,
  );
}

async function updateRecord(
  ctx: CrmCtx,
  object: CrmObjectKey,
  id: string,
  v: Validated,
): Promise<Row> {
  const def = CRM_OBJECTS[object];
  const db = anyDb(ctx);
  const current = await mustMaybe<{
    id: string;
    custom_fields: Record<string, unknown> | null;
    deleted_at: string | null;
  } | null>(
    ctx,
    db
      .from(def.table)
      .select("id, custom_fields, deleted_at")
      .eq("id", id)
      .maybeSingle(),
    `read the ${def.label.toLowerCase()}`,
  );
  if (!current)
    toolError(
      `No ${def.label.toLowerCase()} ${id} that you can see.`,
      "Check the id and object with crm_search.",
    );
  if (current.deleted_at)
    toolError(
      `That ${def.label.toLowerCase()} is in the Recycle Bin.`,
      "Restore it with crm_recycle_bin first.",
    );
  const patch: Record<string, unknown> = { ...v.columns };
  if (Object.keys(v.custom).length)
    patch.custom_fields = { ...(current.custom_fields ?? {}), ...v.custom };
  if (Object.keys(patch).length === 0)
    toolError("Nothing to change.", "Pass `values` or `custom_fields`.");
  const rows = (await must(
    ctx,
    db.from(def.table).update(patch).eq("id", id).select("*"),
    `update the ${def.label.toLowerCase()}`,
  )) as unknown as Row[];
  const row = rows[0];
  if (!row)
    toolError(
      `You can't edit this ${def.label.toLowerCase()}.`,
      `Your CRM role is ${ctx.grant.role}; with this object's visibility you may only edit records you own. Ask the owner or a CRM manager.`,
    );
  return row;
}

async function addAssociations(
  ctx: CrmCtx,
  from: { object: CrmObjectKey; id: string },
  list: z.infer<typeof associationInput>[],
) {
  const out: Record<string, unknown>[] = [];
  for (const a of list) {
    const { error } = await callerDb(ctx)
      .from("mod_crm_associations")
      .insert({
        scope_id: scopeOf(ctx),
        from_object: from.object,
        from_id: from.id,
        to_object: a.object,
        to_id: a.id,
        label: a.label ?? "Related",
      });
    out.push({
      object: a.object,
      id: a.id,
      label: a.label ?? "Related",
      ok: !error,
      ...(error ? { error: error.message } : {}),
    });
  }
  return out;
}

const createRecord = crmTool({
  name: "crm_create_record",
  title: "Create a CRM record",
  description:
    "Create one record. Values are checked against the CRM's schema first " +
    "(crm_describe: field names, types, required fields, picklist values). " +
    "The owner defaults to you. For accounts, contacts, leads and " +
    "opportunities, `associations` links the new record to others. To log a " +
    "call or meeting use crm_log_activity.",
  access: { object: "any", action: "create", account_scoped: true },
  inputSchema: {
    object: objectSchema,
    values: valuesSchema,
    custom_fields: customSchema,
    associations: z.array(associationInput).max(20).optional(),
  },
  auditRefs: (args, result) => ({
    object: String(args.object),
    id: String(
      (result as { record?: { id?: string } } | undefined)?.record?.id ?? "",
    ),
  }),
  run: async (args, ctx) => {
    const object = args.object;
    requireObject(ctx, object);
    const meta = await loadMeta(ctx);
    const v = validateValues(
      object,
      meta,
      args.values,
      args.custom_fields ?? {},
      {
        partial: false,
      },
    );
    if (args.associations?.length && !ASSOC_OBJECTS.includes(object))
      toolError(`${CRM_OBJECTS[object].plural} can't have associations.`);
    const row = await insertRecord(ctx, object, v);
    const associations = args.associations?.length
      ? await addAssociations(ctx, { object, id: row.id }, args.associations)
      : undefined;
    return {
      created: true,
      record: shapeRecord(ctx, object, row),
      ...(associations ? { associations } : {}),
    };
  },
});

const updateRecordTool = crmTool({
  name: "crm_update_record",
  title: "Update a CRM record",
  description:
    "Change fields of one record by id. Move an opportunity's stage by " +
    "setting `stage_name`, a lead's or case's by setting `status` (values " +
    "from crm_describe). Custom fields merge with the existing ones. System " +
    "fields (stamps, sign-up links, billing, conversion) are refused with the " +
    "reason. Owner changes are allowed here or in bulk with crm_assign_owner.",
  idempotent: true,
  access: { object: "any", action: "write", account_scoped: true },
  inputSchema: {
    object: objectSchema,
    id: idSchema,
    values: valuesSchema.optional(),
    custom_fields: customSchema,
  },
  run: async (args, ctx) => {
    const object = args.object;
    requireObject(ctx, object);
    const meta = await loadMeta(ctx);
    const v = validateValues(
      object,
      meta,
      args.values ?? {},
      args.custom_fields ?? {},
      {
        partial: true,
      },
    );
    const row = await updateRecord(ctx, object, args.id, v);
    return { updated: true, record: shapeRecord(ctx, object, row) };
  },
});

/** `https://www.Acme.com/about` → `acme.com`. */
export function domainOf(website: string): string | null {
  const host = website
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .split(/[/?#]/)[0]
    ?.replace(/^www\./, "")
    .replace(/:\d+$/, "");
  return host?.includes(".") ? host : null;
}

const upsertRecord = crmTool({
  name: "crm_upsert_record",
  title: "Create or update a contact, lead or account",
  description:
    "Find a matching record and update it, or create one: contacts and leads " +
    "match by email (case-insensitive); accounts by website domain, then by " +
    "exact name. Returns `matched` (updated), `created`, or `ambiguous` with " +
    "the candidates (nothing written — update the right one by id).",
  idempotent: true,
  access: { object: "any", action: "write", account_scoped: true },
  inputSchema: {
    object: z.enum(["account", "contact", "lead"]),
    match: z
      .object({
        email: z.string().max(320).optional(),
        website: z.string().max(500).optional(),
        name: z.string().max(255).optional(),
      })
      .optional()
      .describe("What to match on; defaults to the same keys in `values`."),
    values: valuesSchema,
    custom_fields: customSchema,
  },
  run: async (args, ctx) => {
    const object = args.object;
    requireObject(ctx, object);
    const def = CRM_OBJECTS[object];
    const scope = scopeOf(ctx);
    const meta = await loadMeta(ctx);
    const str = (v: unknown) =>
      typeof v === "string" && v.trim() ? v.trim() : null;
    const db = anyDb(ctx);
    let candidates: Row[] = [];
    let matchedOn: string;

    const base = () =>
      db
        .from(def.table)
        .select(
          `id, ${def.titleField}, ${object === "account" ? "website" : "email"}`,
        )
        .eq("scope_id", scope)
        .is("deleted_at", null);

    if (object === "account") {
      const website = str(args.match?.website) ?? str(args.values.website);
      const name = str(args.match?.name) ?? str(args.values.name);
      const domain = website ? domainOf(website) : null;
      if (!domain && !name)
        toolError(
          "Give a website or a name to match accounts on.",
          "Set match.website / match.name or values.website / values.name.",
        );
      matchedOn = domain ? `website domain ${domain}` : `name "${name}"`;
      if (domain) {
        const rows = (await must(
          ctx,
          base()
            .ilike("website", `%${escapeLike(domain)}%`)
            .limit(50),
          "look for matching accounts",
        )) as unknown as Row[];
        candidates = rows.filter(
          (r) =>
            typeof r.website === "string" && domainOf(r.website) === domain,
        );
      }
      if (candidates.length === 0 && name) {
        matchedOn = `name "${name}"`;
        candidates = (await must(
          ctx,
          base().ilike("name", escapeLike(name)).limit(10),
          "look for matching accounts",
        )) as unknown as Row[];
      }
    } else {
      const email = str(args.match?.email) ?? str(args.values.email);
      if (!email)
        toolError(
          `Give an email to match ${def.plural.toLowerCase()} on.`,
          "Set match.email or values.email.",
        );
      matchedOn = `email ${email}`;
      candidates = (await must(
        ctx,
        base().ilike("email", escapeLike(email)).limit(10),
        `look for matching ${def.plural.toLowerCase()}`,
      )) as unknown as Row[];
    }

    if (candidates.length > 1)
      return {
        result: "ambiguous",
        matched_on: matchedOn,
        candidates: candidates.map((r) => refOf(ctx, object, r)),
        hint: "Several records match. Update the right one with crm_update_record (or merge them with crm_merge_records).",
      };
    const match = candidates[0];
    if (match) {
      const v = validateValues(
        object,
        meta,
        args.values,
        args.custom_fields ?? {},
        { partial: true },
      );
      const row = await updateRecord(ctx, object, match.id, v);
      return {
        result: "matched",
        matched_on: matchedOn,
        record: shapeRecord(ctx, object, row),
      };
    }
    const v = validateValues(
      object,
      meta,
      args.values,
      args.custom_fields ?? {},
      { partial: false },
    );
    const row = await insertRecord(ctx, object, v);
    return {
      result: "created",
      matched_on: matchedOn,
      record: shapeRecord(ctx, object, row),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Delete and the Recycle Bin                                                  */
/* -------------------------------------------------------------------------- */

const deleteRecords = crmTool({
  name: "crm_delete_records",
  title: "Delete CRM records (Recycle Bin)",
  description:
    "Move records to the Recycle Bin (restorable for 30 days with " +
    "crm_recycle_bin). Each id is checked on its own: reps may delete only " +
    "records they own; admins and managers any. Returns a result per id. " +
    "WARNING: deleted records disappear from lists, reports and the timeline.",
  destructive: true,
  idempotent: true,
  access: { object: "any", action: "delete", account_scoped: true },
  inputSchema: {
    object: objectSchema,
    ids: z.array(idSchema).min(1).max(100),
  },
  run: async (args, ctx) => {
    const object = args.object;
    requireObject(ctx, object);
    const def = CRM_OBJECTS[object];
    const db = anyDb(ctx);
    const now = new Date().toISOString();
    const results: Record<string, unknown>[] = [];
    for (const id of [...new Set(args.ids)]) {
      const { data, error } = await db
        .from(def.table)
        .update({ deleted_at: now })
        .eq("id", id)
        .is("deleted_at", null)
        .select(
          `id, ${def.titleField}${object === "case" ? ", case_number" : ""}`,
        );
      const row = (data as unknown as Row[] | null)?.[0];
      if (error) results.push({ id, result: "skipped", reason: error.message });
      else if (row)
        results.push({ ...refOf(ctx, object, row), result: "deleted" });
      else
        results.push({
          id,
          result: "skipped",
          reason: "Not found, already in the Recycle Bin, or you can't edit it",
        });
    }
    return {
      object,
      deleted: results.filter((r) => r.result === "deleted").length,
      skipped: results.filter((r) => r.result === "skipped").length,
      results,
    };
  },
});

const recycleBin = crmTool({
  name: "crm_recycle_bin",
  title: "Recycle Bin: list, restore or purge",
  description:
    "`list` deleted records you can see (yours; admins and managers: all), " +
    "newest first. `restore` puts records back. `purge` deletes them for " +
    "good (CRM admins only). WARNING: purge can't be undone.",
  destructive: true,
  access: { object: "any", action: "delete", account_scoped: true },
  inputSchema: {
    action: z.enum(["list", "restore", "purge"]),
    object: objectSchema
      .optional()
      .describe("Required for restore and purge; filters list."),
    ids: z
      .array(idSchema)
      .max(100)
      .optional()
      .describe("Records to restore or purge."),
    limit: z.number().int().min(1).max(100).optional(),
    after: z.string().max(2000).optional(),
  },
  run: async (args, ctx) => {
    const scope = scopeOf(ctx);
    const db = anyDb(ctx);
    if (args.action === "list") {
      const objects = args.object ? [args.object] : [...OBJECT_KEYS];
      const limit = pageSize(args.limit);
      const cursor = args.after ? decodeCursor(args.after) : null;
      const rows: (Row & { object: CrmObjectKey })[] = [];
      for (const object of objects) {
        if (ctx.grant.kind !== "staff" && object === "lead") continue;
        const def = CRM_OBJECTS[object];
        const cols = `id, ${def.titleField}, deleted_at, owner_id${object === "case" ? ", case_number" : ""}`;
        let q = db
          .from(def.table)
          .select(cols)
          .eq("scope_id", scope)
          .not("deleted_at", "is", null);
        if (cursor) {
          const at = treeValue(cursor.v[0]);
          q = q.or(
            `deleted_at.lt.${at},and(deleted_at.eq.${at},id.gt.${treeValue(cursor.id)})`,
          );
        }
        q = limitToGrant(q, object, ctx.grant);
        const data = (await must(
          ctx,
          q
            .order("deleted_at", { ascending: false })
            .order("id")
            .limit(limit + 1),
          "read the Recycle Bin",
        )) as unknown as Row[];
        rows.push(...data.map((r) => ({ ...r, object })));
      }
      rows.sort(
        (a, b) =>
          String(b.deleted_at).localeCompare(String(a.deleted_at)) ||
          a.id.localeCompare(b.id),
      );
      const page = pageOf(rows, limit, (r) => ({
        v: [String(r.deleted_at)],
        id: r.id,
      }));
      return {
        items: page.items.map((r) => ({
          ...refOf(ctx, r.object, r),
          deleted_at: r.deleted_at,
          owner_id: r.owner_id,
        })),
        next_cursor: page.next_cursor,
        note: "Records stay in the Recycle Bin for 30 days.",
      };
    }

    if (!args.object || !args.ids?.length)
      toolError(
        `${args.action} needs \`object\` and \`ids\`.`,
        "List the bin first to find them.",
      );
    const object = args.object;
    requireObject(ctx, object);
    const def = CRM_OBJECTS[object];
    if (args.action === "purge" && ctx.grant.role !== "admin")
      toolError(
        "Only CRM admins can purge the Recycle Bin.",
        "Restore the records instead, or ask an admin.",
      );
    const results: Record<string, unknown>[] = [];
    for (const id of [...new Set(args.ids)]) {
      const base =
        args.action === "restore"
          ? db.from(def.table).update({ deleted_at: null }).eq("id", id)
          : db.from(def.table).delete().eq("id", id);
      const { data, error } = await base
        .not("deleted_at", "is", null)
        .select(
          `id, ${def.titleField}${object === "case" ? ", case_number" : ""}`,
        );
      const row = (data as unknown as Row[] | null)?.[0];
      if (error) results.push({ id, result: "skipped", reason: error.message });
      else if (row)
        results.push({
          ...refOf(ctx, object, row),
          result: args.action === "restore" ? "restored" : "purged",
        });
      else
        results.push({
          id,
          result: "skipped",
          reason: "Not in the Recycle Bin, or you can't change it",
        });
    }
    return { object, action: args.action, results };
  },
});

/* -------------------------------------------------------------------------- */
/* Bulk edits and owners                                                       */
/* -------------------------------------------------------------------------- */

function perIdSummary(
  rows: { id: string; result: string; reason: string | null }[],
) {
  const count = (r: string) => rows.filter((x) => x.result === r).length;
  return {
    changed: count("changed"),
    unchanged: count("unchanged"),
    skipped: count("skipped"),
    results: rows.map((r) => ({
      id: r.id,
      result: r.result,
      ...(r.reason ? { reason: r.reason } : {}),
    })),
  };
}

const bulkUpdate = crmTool({
  name: "crm_bulk_update",
  title: "Set one field on many records",
  description:
    "Set one allow-listed picklist field (crm_describe → bulk_editable, e.g. " +
    "opportunity stage_name, lead status, task status) to one value on up to " +
    "500 records. Reports changed / unchanged / skipped (with the reason) per id.",
  idempotent: true,
  access: { object: "any", action: "write", account_scoped: true },
  inputSchema: {
    object: objectSchema,
    ids: z.array(idSchema).min(1).max(500),
    field: z.string().max(60),
    value: z.string().max(255),
  },
  auditRefs: (args) => ({
    object: String(args.object),
    field: String(args.field),
    ids: String((args.ids as unknown[]).length),
  }),
  run: async (args, ctx) => {
    requireObject(ctx, args.object);
    const allowed = BULK_UPDATE_FIELDS[args.object] ?? [];
    if (!allowed.includes(args.field))
      toolError(
        `${args.field} can't be bulk edited on ${CRM_OBJECTS[args.object].plural.toLowerCase()}.`,
        allowed.length
          ? `Bulk-editable: ${allowed.join(", ")}. For other fields use crm_update_record per record.`
          : "Use crm_update_record per record.",
      );
    const meta = await loadMeta(ctx);
    validateValues(
      args.object,
      meta,
      { [args.field]: args.value },
      {},
      { partial: true },
    );
    const rows = await must(
      ctx,
      callerDb(ctx).rpc("mod_crm_bulk_update_each", {
        _scope: scopeOf(ctx),
        _object: args.object,
        _ids: args.ids,
        _field: args.field,
        _value: args.value,
      }),
      "bulk edit",
    );
    return {
      object: args.object,
      field: args.field,
      value: args.value,
      ...perIdSummary(rows),
    };
  },
});

const assignOwner = crmTool({
  name: "crm_assign_owner",
  title: "Change the owner of records",
  description:
    'Give up to 500 records of one object to a CRM member ("me", a user id ' +
    "or an email; crm_list_members lists them). The new owner is notified. " +
    "Reports changed / unchanged / skipped (with the reason) per id.",
  idempotent: true,
  access: { object: "any", action: "write", account_scoped: false },
  inputSchema: {
    object: objectSchema,
    ids: z.array(idSchema).min(1).max(500),
    owner: z.string().min(1).max(320),
  },
  auditRefs: (args) => ({
    object: String(args.object),
    ids: String((args.ids as unknown[]).length),
  }),
  run: async (args, ctx) => {
    requireObject(ctx, args.object);
    const owner = resolveMember(ctx, await loadMembers(ctx), args.owner);
    const rows = await must(
      ctx,
      callerDb(ctx).rpc("mod_crm_set_owner_each", {
        _scope: scopeOf(ctx),
        _object: args.object,
        _ids: args.ids,
        _owner: owner.user_id,
      }),
      "change owners",
    );
    return {
      object: args.object,
      owner: {
        user_id: owner.user_id,
        name: owner.display_name,
        email: owner.email,
      },
      ...perIdSummary(rows),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Convert, merge, associate                                                   */
/* -------------------------------------------------------------------------- */

const convertLead = crmTool({
  name: "crm_convert_lead",
  title: "Convert a lead",
  description:
    "Convert a lead into a contact and an account (new, or an existing " +
    "`account_id`), and optionally an opportunity. Its activity moves to the " +
    "contact. Pass `contact_id` to merge into an existing contact instead of " +
    "creating one.",
  access: { object: "lead", action: "write", account_scoped: false },
  inputSchema: {
    lead_id: idSchema,
    account_id: idSchema.optional().describe("Use this existing account."),
    account_name: z
      .string()
      .max(255)
      .optional()
      .describe("Name for a new account (default: the lead's company)."),
    contact_id: idSchema.optional().describe("Use this existing contact."),
    create_opportunity: z.boolean().default(true),
    opportunity_name: z.string().max(120).optional(),
    owner: z
      .string()
      .max(320)
      .optional()
      .describe(
        'Owner of the new records: "me", a user id or an email (default: the lead\'s owner).',
      ),
    converted_status: z
      .string()
      .max(80)
      .optional()
      .describe("Lead status to set (a converted status from crm_describe)."),
  },
  run: async (args, ctx) => {
    const owner = args.owner
      ? resolveMember(ctx, await loadMembers(ctx), args.owner)
      : null;
    const res = (await must(
      ctx,
      callerDb(ctx).rpc("mod_crm_convert_lead", {
        _lead: args.lead_id,
        _account_id: args.account_id,
        _account_name: args.account_name,
        _contact_id: args.contact_id,
        _create_opportunity: args.create_opportunity,
        _opportunity_name: args.opportunity_name,
        _owner: owner?.user_id,
        _converted_status: args.converted_status,
      }),
      "convert the lead",
    )) as unknown as {
      account_id: string;
      contact_id: string;
      opportunity_id: string | null;
    };
    const [acc, con, opp] = await Promise.all([
      titlesFor(ctx, "account", [res.account_id]),
      titlesFor(ctx, "contact", [res.contact_id]),
      res.opportunity_id
        ? titlesFor(ctx, "opportunity", [res.opportunity_id])
        : Promise.resolve(new Map<string, Row>()),
    ]);
    const ref = (
      object: CrmObjectKey,
      id: string | null,
      m: Map<string, Row>,
    ) => (id ? refOf(ctx, object, m.get(id) ?? { id }) : null);
    return {
      converted: true,
      lead_id: args.lead_id,
      account: ref("account", res.account_id, acc),
      contact: ref("contact", res.contact_id, con),
      opportunity: ref("opportunity", res.opportunity_id, opp),
    };
  },
});

const mergeRecords = crmTool({
  name: "crm_merge_records",
  title: "Merge duplicate records",
  description:
    "Merge duplicate accounts, contacts or leads into a master record: " +
    "children, cases, activity and associations move to the master and the " +
    "duplicates go to the Recycle Bin. `values` then sets fields on the master " +
    "(checked like an edit; ownership changes go through crm_assign_owner). " +
    "WARNING: the duplicates are binned.",
  destructive: true,
  access: { object: "any", action: "delete", account_scoped: false },
  inputSchema: {
    object: z.enum(["account", "contact", "lead"]),
    master_id: idSchema,
    duplicate_ids: z.array(idSchema).min(1).max(10),
    values: valuesSchema.optional(),
  },
  run: async (args, ctx) => {
    requireObject(ctx, args.object);
    if (args.duplicate_ids.includes(args.master_id))
      toolError("The master can't also be a duplicate.");
    if (args.values && Object.keys(args.values).length) {
      const meta = await loadMeta(ctx);
      validateValues(args.object, meta, args.values, {}, { partial: true });
    }
    await must(
      ctx,
      callerDb(ctx).rpc("mod_crm_merge", {
        _object: args.object,
        _master: args.master_id,
        _losers: args.duplicate_ids,
        _values: (args.values ?? {}) as never,
      }),
      "merge the records",
    );
    const master = (await titlesFor(ctx, args.object, [args.master_id])).get(
      args.master_id,
    );
    return {
      merged: true,
      master: master
        ? refOf(ctx, args.object, master)
        : { id: args.master_id, object: args.object },
      binned: args.duplicate_ids,
    };
  },
});

const associate = crmTool({
  name: "crm_associate",
  title: "Associate records",
  description:
    "`add` or `remove` an association between two accounts, contacts, leads " +
    "or opportunities, with a label (crm_describe → association_labels; " +
    'default "Related") and an optional primary flag. Associations show on ' +
    "both records.",
  idempotent: true,
  access: { object: "any", action: "write", account_scoped: true },
  inputSchema: {
    action: z.enum(["add", "remove"]),
    from: z.object({
      object: z.enum(["account", "contact", "lead", "opportunity"]),
      id: idSchema,
    }),
    to: z.object({
      object: z.enum(["account", "contact", "lead", "opportunity"]),
      id: idSchema,
    }),
    label: z.string().max(80).optional(),
    is_primary: z.boolean().optional(),
  },
  run: async (args, ctx) => {
    requireObject(ctx, args.from.object);
    requireObject(ctx, args.to.object);
    const db = callerDb(ctx);
    const scope = scopeOf(ctx);
    if (args.action === "remove") {
      let q = db
        .from("mod_crm_associations")
        .delete()
        .eq("scope_id", scope)
        .or(
          `and(from_object.eq.${args.from.object},from_id.eq.${args.from.id},to_object.eq.${args.to.object},to_id.eq.${args.to.id}),` +
            `and(from_object.eq.${args.to.object},from_id.eq.${args.to.id},to_object.eq.${args.from.object},to_id.eq.${args.from.id})`,
        );
      if (args.label) q = q.eq("label", args.label);
      const removed = await must(
        ctx,
        q.select("id, label"),
        "remove the association",
      );
      return {
        action: "remove",
        removed: removed.length,
        ...(removed.length
          ? {}
          : { hint: "No such association (or you can't change it)." }),
      };
    }
    const label = args.label ?? "Related";
    const meta = await loadMeta(ctx);
    const labels = [
      ...meta.values("association", `${args.from.object}:${args.to.object}`),
      ...meta.values("association", `${args.to.object}:${args.from.object}`),
    ].map((p) => p.value);
    if (labels.length && label !== "Related" && !labels.includes(label))
      toolError(
        `"${label}" isn't an association label here.`,
        `Labels: Related, ${labels.join(", ")}.`,
      );
    const { data, error } = await db
      .from("mod_crm_associations")
      .insert({
        scope_id: scope,
        from_object: args.from.object,
        from_id: args.from.id,
        to_object: args.to.object,
        to_id: args.to.id,
        label,
        is_primary: args.is_primary ?? false,
      })
      .select("id, label, is_primary")
      .single();
    if (error?.code === "23505") {
      if (args.is_primary !== undefined) {
        await must(
          ctx,
          db
            .from("mod_crm_associations")
            .update({ is_primary: args.is_primary })
            .eq("scope_id", scope)
            .eq("from_object", args.from.object)
            .eq("from_id", args.from.id)
            .eq("to_object", args.to.object)
            .eq("to_id", args.to.id)
            .eq("label", label),
          "update the association",
        );
      }
      return { action: "add", already_associated: true, label };
    }
    if (error) dbError(ctx, error, "add the association");
    return { action: "add", association: data };
  },
});

export const recordTools = [
  search,
  listRecords,
  getRecords,
  createRecord,
  updateRecordTool,
  upsertRecord,
  deleteRecords,
  recycleBin,
  bulkUpdate,
  assignOwner,
  convertLead,
  mergeRecords,
  associate,
];
