/**
 * Helpers every CRM tool shares: the caller's database client, the CRM it
 * works in, errors the model can act on, result shaping and the CRM's field
 * metadata (registry + custom fields + picklists).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ModMcpContext, ModMcpTool } from "@acme/mod-kit/server";
import { McpToolError, toolError } from "@acme/mod-kit/mcp";
import { defineMcpTool } from "@acme/mod-kit/server";

import type { CrmDb } from "../../data/db";
import type { Database } from "../../db/database.types";
import type { CrmObjectKey, FieldDef } from "../../registry";
import type { CrmGrant, CrmToolAccess } from "./authz";
import { dynDb, errorMessage } from "../../data/db";
import { CRM_OBJECTS, mergeCustomFields, recordHref } from "../../registry";
import { objectAllowed, toolVisible } from "./authz";

export type CrmCtx = ModMcpContext<CrmGrant>;
export type PicklistRow =
  Database["public"]["Tables"]["mod_crm_picklist_values"]["Row"];
export type FieldDefinitionRow =
  Database["public"]["Tables"]["mod_crm_field_definitions"]["Row"];
export type Row = Record<string, unknown> & { id: string };

export const OBJECT_KEYS = [
  "account",
  "contact",
  "lead",
  "opportunity",
  "case",
  "task",
  "event",
  "note",
] as const satisfies readonly CrmObjectKey[];

export const objectSchema = z
  .enum(OBJECT_KEYS)
  .describe(
    "CRM object: account, contact, lead, opportunity, case, task, event or note.",
  );
export const idSchema = z.uuid().describe("Record id (a UUID).");

/* -------------------------------------------------------------------------- */
/* Tool definitions                                                            */
/* -------------------------------------------------------------------------- */

/** Every tool's access declaration, by name (tests and docs read it). */
export const TOOL_ACCESS = new Map<string, CrmToolAccess>();

/**
 * Define a CRM tool: it acts as the caller (`asCaller`), declares what it
 * touches (`access`), and is offered only to grants `toolVisible` allows.
 */
export function crmTool<S extends z.ZodRawShape>(
  tool: Omit<ModMcpTool<S, CrmGrant>, "asCaller"> & {
    access: CrmToolAccess;
  },
): ModMcpTool {
  const { access, visible, ...rest } = tool;
  TOOL_ACCESS.set(tool.name, access);
  return defineMcpTool<S, CrmGrant>({
    ...rest,
    asCaller: true,
    // `visible` overrides the access rule (crm_whoami: anyone authorized).
    visible: visible ?? ((grant) => toolVisible(access, grant)),
  });
}

/* -------------------------------------------------------------------------- */
/* Database and scope                                                          */
/* -------------------------------------------------------------------------- */

/** The caller's client, typed with the CRM tables (RLS applies). */
export function callerDb(ctx: CrmCtx): CrmDb {
  return ctx.asCaller() as unknown as CrmDb;
}

/** Untyped client for tables chosen at runtime. */
export function anyDb(ctx: CrmCtx): SupabaseClient {
  return dynDb(callerDb(ctx));
}

/** The CRM this call works in. */
export function scopeOf(ctx: CrmCtx): string {
  const scope = ctx.grant.scopeId;
  if (!scope)
    toolError(
      "You don't have a CRM yet.",
      "Open /a/crm in the app once (that creates the company CRM), then call crm_whoami.",
    );
  return scope;
}

/** Refuse objects the caller's grant can't use. */
export function requireObject(ctx: CrmCtx, object: CrmObjectKey): void {
  if (!objectAllowed(object, ctx.grant))
    toolError(`You can't use ${CRM_OBJECTS[object].plural.toLowerCase()}.`);
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                      */
/* -------------------------------------------------------------------------- */

interface PgError {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

/**
 * Turn a PostgREST / Postgres error into an error the model can act on: the
 * database's own message plus what to do next.
 */
export function dbError(ctx: CrmCtx, err: unknown, doing: string): never {
  if (err instanceof McpToolError) throw err;
  const e = (err ?? {}) as PgError;
  const msg = errorMessage(err);
  const role = ctx.grant.role ?? "none";
  switch (e.code) {
    case "42501":
      return toolError(
        `You can't ${doing}: ${msg}.`,
        `Your CRM role is ${role}; reps edit what record visibility allows, read_only members can't change anything, and settings need admin. Ask a CRM admin, or call crm_whoami to see what you can do.`,
      );
    case "23514":
      return toolError(
        `Couldn't ${doing}: ${msg}.`,
        "Check the allowed values with crm_describe (picklists, stages, custom fields) and try again.",
      );
    case "23503":
      return toolError(
        `Couldn't ${doing}: a linked record doesn't exist in this CRM (${msg}).`,
        "Find the right id with crm_search or crm_list_records.",
      );
    case "23505":
      return toolError(
        `Couldn't ${doing}: it already exists (${msg}).`,
        "Look it up instead of creating it again.",
      );
    case "22P02":
    case "22007":
    case "22008":
      return toolError(
        `Couldn't ${doing}: a value has the wrong format (${msg}).`,
        "Ids are UUIDs, dates YYYY-MM-DD, date-times ISO 8601, numbers plain numbers.",
      );
    case "P0002":
    case "PGRST116":
      return toolError(
        `Couldn't ${doing}: not found.`,
        "Check the id with crm_search; the record may be in the Recycle Bin (crm_recycle_bin) or not visible to you.",
      );
    case "22023":
      return toolError(`Couldn't ${doing}: ${msg}.`);
    default:
      return toolError(`Couldn't ${doing}: ${msg}.`);
  }
}

/** Await a Supabase call; throw a tool error on failure (or no data). */
export async function must<T>(
  ctx: CrmCtx,
  p: PromiseLike<{ data: T; error: unknown }>,
  doing: string,
): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) dbError(ctx, error, doing);
  if (data === null || data === undefined)
    toolError(`Couldn't ${doing}: no data came back.`);
  return data;
}

/** Like `must`, for calls that may return nothing (maybeSingle). */
export async function mustMaybe<T>(
  ctx: CrmCtx,
  p: PromiseLike<{ data: T; error: unknown }>,
  doing: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) dbError(ctx, error, doing);
  return data;
}

/* -------------------------------------------------------------------------- */
/* Results                                                                     */
/* -------------------------------------------------------------------------- */

/** Columns never worth sending to a model. */
const NOISE = new Set([
  "scope_id",
  "org_id",
  "user_id",
  "hs_properties",
  "hs_associations",
  "sf_system_modstamp",
  "hs_lastmodifieddate",
]);

export function recordUrl(
  ctx: Pick<CrmCtx, "origin">,
  object: CrmObjectKey,
  id: string,
): string {
  return `${ctx.origin.replace(/\/$/, "")}${recordHref(object, id)}`;
}

/** A record's display title (contacts/leads: name; cases: #number subject). */
export function titleOf(object: CrmObjectKey, row: Record<string, unknown>) {
  const def = CRM_OBJECTS[object];
  const t = row[def.titleField];
  if (object === "case") {
    const n = typeof row.case_number === "string" ? `#${row.case_number} ` : "";
    return `${n}${typeof t === "string" ? t : ""}`.trim() || def.label;
  }
  return typeof t === "string" && t
    ? t
    : `(untitled ${def.label.toLowerCase()})`;
}

/** The reference every result carries: id, object, title, url. */
export function refOf(
  ctx: Pick<CrmCtx, "origin">,
  object: CrmObjectKey,
  row: Record<string, unknown> & { id: string },
) {
  return {
    id: row.id,
    object,
    title: titleOf(object, row),
    url: recordUrl(ctx, object, row.id),
  };
}

/**
 * Columns a tool shows under another name, because they'd clash with the
 * reference keys every result has: contacts' and leads' job `title` is
 * `job_title` (results, crm_describe, filters; writes accept either).
 */
export const COLUMN_ALIASES: Partial<
  Record<CrmObjectKey, Record<string, string>>
> = {
  contact: { title: "job_title" },
  lead: { title: "job_title" },
};

/** A column's name in tool input and output. */
export function fieldName(object: CrmObjectKey, column: string): string {
  return COLUMN_ALIASES[object]?.[column] ?? column;
}

/** The column behind a field name from tool input (`job_title` → `title`). */
export function columnOf(object: CrmObjectKey, name: string): string {
  const aliases = COLUMN_ALIASES[object];
  if (!aliases) return name;
  for (const [column, alias] of Object.entries(aliases))
    if (alias === name) return column;
  return name;
}

/** A record as a tool returns it: the reference first, then its fields. */
export function shapeRecord(
  ctx: Pick<CrmCtx, "origin">,
  object: CrmObjectKey,
  row: Row,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...refOf(ctx, object, row) };
  for (const [k, v] of Object.entries(row)) {
    if (k === "id" || NOISE.has(k)) continue;
    if (
      k === "custom_fields" &&
      v &&
      typeof v === "object" &&
      !Object.keys(v).length
    )
      continue;
    out[fieldName(object, k)] = v;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Metadata: fields, picklists, members                                        */
/* -------------------------------------------------------------------------- */

export interface CrmMeta {
  defs: FieldDefinitionRow[];
  picklists: PicklistRow[];
  /** Standard + active custom fields of an object. */
  fields: (object: CrmObjectKey) => FieldDef[];
  /** Values of one picklist (active only unless `all`). */
  values: (object: string, field: string, all?: boolean) => PicklistRow[];
}

export async function loadMeta(ctx: CrmCtx): Promise<CrmMeta> {
  const db = callerDb(ctx);
  const scope = scopeOf(ctx);
  const [defs, picklists] = await Promise.all([
    must(
      ctx,
      db
        .from("mod_crm_field_definitions")
        .select("*")
        .eq("scope_id", scope)
        .order("sort_order"),
      "read custom fields",
    ),
    must(
      ctx,
      db
        .from("mod_crm_picklist_values")
        .select("*")
        .eq("scope_id", scope)
        .order("sort_order"),
      "read picklists",
    ),
  ]);
  return {
    defs,
    picklists,
    fields: (object) => mergeCustomFields(object, defs),
    values: (object, field, all = false) =>
      picklists.filter(
        (p) => p.object === object && p.field === field && (all || p.is_active),
      ),
  };
}

export interface MemberRow {
  user_id: string;
  display_name: string | null;
  email: string | null;
  role: string;
  workspace_role: string | null;
  role_override: string | null;
}

export async function loadMembers(ctx: CrmCtx): Promise<MemberRow[]> {
  const db = callerDb(ctx);
  return await must(
    ctx,
    db.rpc("mod_crm_workspace_members", { _scope: scopeOf(ctx) }),
    "list CRM members",
  );
}

export function memberLabel(m: MemberRow): string {
  return m.display_name ?? m.email ?? m.user_id;
}

/** Resolve "me", a user id, an email or a name to a CRM member. */
export function resolveMember(
  ctx: CrmCtx,
  members: readonly MemberRow[],
  ref: string,
): MemberRow {
  const want = ref.trim();
  if (want.toLowerCase() === "me") {
    const me = members.find((m) => m.user_id === ctx.userId);
    if (me) return me;
    toolError("You aren't listed as a member of this CRM.");
  }
  const lower = want.toLowerCase();
  const exact = members.filter(
    (m) => m.user_id === want || m.email?.toLowerCase() === lower,
  );
  if (exact.length === 1 && exact[0]) return exact[0];
  const named = members.filter((m) => m.display_name?.toLowerCase() === lower);
  if (named.length === 1 && named[0]) return named[0];
  const options = members
    .slice(0, 20)
    .map((m) => `${memberLabel(m)} <${m.email ?? m.user_id}>`)
    .join(", ");
  return toolError(
    named.length > 1
      ? `More than one CRM member is called "${want}".`
      : `No CRM member matches "${want}".`,
    `Use "me", a user id or an email. Members: ${options}. (crm_list_members lists them all.)`,
  );
}

/** Today in UTC (YYYY-MM-DD), the date the "today"/"overdue" views use. */
export function todayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Load records' titles by id for one object (for references in results). */
export async function titlesFor(
  ctx: CrmCtx,
  object: CrmObjectKey,
  ids: readonly string[],
): Promise<Map<string, Row>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return new Map();
  const def = CRM_OBJECTS[object];
  const cols = ["id", def.titleField, object === "case" ? "case_number" : null]
    .filter(Boolean)
    .join(", ");
  const rows = (await must(
    ctx,
    anyDb(ctx).from(def.table).select(cols).in("id", unique),
    `read ${def.plural.toLowerCase()}`,
  )) as unknown as Row[];
  return new Map(rows.map((r) => [r.id, r]));
}
