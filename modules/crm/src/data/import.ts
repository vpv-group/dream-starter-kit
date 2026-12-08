/**
 * CSV import planning (pure): map columns, coerce values, resolve lookups,
 * match existing records and explain every skipped row. The wizard runs the
 * plan, then writes through the user's RLS client.
 */
import type { CrmObjectKey, FieldDef } from "../registry";
import type { CsvFormat } from "./csv";
import { CRM_OBJECTS } from "../registry";
import { buildRecordSchema } from "../validators/record";

/** Pseudo-targets besides real fields. */
export const EXTERNAL_ID_TARGETS = ["sf_id", "hs_object_id"] as const;
export const OWNER_EMAIL_TARGET = "owner_email";
export type MapTarget = string | null;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Header → target field (column, sf_id, hs_object_id, owner_email) or null. */
export function autoMap(
  headers: readonly string[],
  fields: readonly FieldDef[],
  format: CsvFormat,
): Record<string, MapTarget> {
  const out: Record<string, MapTarget> = {};
  const used = new Set<string>();
  const editable = fields.filter((f) => !f.readOnly || f.column === "owner_id");
  for (const h of headers) {
    const n = norm(h);
    let target: MapTarget = null;
    if (format === "salesforce" && n === "id") target = "sf_id";
    else if (
      n === "hubspotid" ||
      (format === "hubspot" &&
        ["recordid", "hsobjectid", "companyid", "contactid", "dealid"].includes(
          n,
        ))
    )
      target = "hs_object_id";
    else if (
      [
        "owneremail",
        "recordowneremail",
        "accountowneremail",
        "leadowneremail",
        "contactowneremail",
        "opportunityowneremail",
        "hubspotowneremail",
      ].includes(n)
    )
      target = OWNER_EMAIL_TARGET;
    else {
      const match = editable.find(
        (f) =>
          (format === "salesforce" && norm(f.sfApiName) === n) ||
          (format === "hubspot" &&
            f.hubspot !== undefined &&
            norm(f.hubspot) === n) ||
          norm(f.label) === n ||
          norm(f.column) === n ||
          norm(f.sfApiName) === n,
      );
      // Polymorphic ids (WhoId/WhatId, a note's ParentId) map to several
      // lookup columns on one object: leave those for the user to choose.
      const shared =
        match !== undefined &&
        editable.filter((f) => f.sfApiName === match.sfApiName).length > 1;
      if (match && !shared) target = match.column;
    }
    if (target && used.has(target)) target = null;
    if (target) used.add(target);
    out[h] = target;
  }
  return out;
}

const TRUE = new Set(["true", "1", "yes", "y", "x", "checked"]);
const FALSE = new Set(["false", "0", "no", "n", ""]);

/** Coerce a CSV string for a field. Returns { value } or { error }. */
export function coerce(
  fd: FieldDef,
  raw: string,
): { value: unknown } | { error: string } {
  const v = raw.trim();
  if (v === "") return { value: fd.type === "checkbox" ? false : null };
  switch (fd.type) {
    case "checkbox":
      if (TRUE.has(v.toLowerCase())) return { value: true };
      if (FALSE.has(v.toLowerCase())) return { value: false };
      return { error: `${fd.label} "${v}" isn't true or false.` };
    case "number":
    case "currency":
    case "percent": {
      const n = Number(v.replace(/[$€£,\s%]/g, ""));
      return Number.isFinite(n)
        ? { value: n }
        : { error: `${fd.label} "${v}" isn't a number.` };
    }
    case "date": {
      const d = parseDate(v);
      return d ? { value: d } : { error: `${fd.label} "${v}" isn't a date.` };
    }
    case "datetime": {
      const t = new Date(v);
      return Number.isNaN(t.getTime())
        ? { error: `${fd.label} "${v}" isn't a date and time.` }
        : { value: t.toISOString() };
    }
    case "multi_picklist":
      return {
        value: v
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean),
      };
    default:
      return { value: v };
  }
}

/** ISO (2026-12-12), US (12/12/2026) or Salesforce export datetimes → YYYY-MM-DD. */
export function parseDate(v: string): string | null {
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (m)
    return `${m[3]}-${(m[1] ?? "").padStart(2, "0")}-${(m[2] ?? "").padStart(2, "0")}`;
  return null;
}

export interface LookupIndex {
  bySfId: Map<string, string>;
  byHsId: Map<string, string>;
  byTitle: Map<string, string>;
}

export interface ExistingIndex extends LookupIndex {
  /** Lowercased email → id (contacts, leads). */
  byEmail: Map<string, string>;
}

export type MatchBy = "external_id" | "external_id_then_key" | "none";

export interface PlannedRow {
  row: number;
  action: "create" | "update";
  id?: string;
  title: string;
  values: Record<string, unknown>;
  custom: Record<string, unknown>;
}

export interface SkippedRow {
  row: number;
  title: string;
  reason: string;
}

export interface ImportPlan {
  create: PlannedRow[];
  update: PlannedRow[];
  skipped: SkippedRow[];
  /** Picklist values in the file that the workspace doesn't have. */
  unknownValues: { field: string; value: string }[];
}

export interface PlanInput {
  object: CrmObjectKey;
  headers: string[];
  rows: string[][];
  mapping: Record<string, MapTarget>;
  fields: FieldDef[];
  /** field column → allowed picklist values (active). */
  picklists: Record<string, Set<string>>;
  existing: ExistingIndex;
  /** Lookup indexes for referenced objects. */
  lookups: Partial<Record<CrmObjectKey, LookupIndex>>;
  /** Lowercased member email → user id. */
  members: Map<string, string>;
  matchBy: MatchBy;
  defaultOwnerId: string;
}

export function planImport(input: PlanInput): ImportPlan {
  const def = CRM_OBJECTS[input.object];
  const plan: ImportPlan = {
    create: [],
    update: [],
    skipped: [],
    unknownValues: [],
  };
  const unknown = new Map<string, { field: string; value: string }>();
  const seenExternal = new Map<string, number>();
  const createSchema = buildRecordSchema(input.fields);
  const updateSchema = buildRecordSchema(input.fields, { partial: true });
  const byColumn = new Map(input.fields.map((f) => [f.column, f]));
  const headerIdx = new Map(input.headers.map((h, i) => [h, i]));

  input.rows.forEach((cells, i) => {
    const rowNo = i + 2; // header is line 1
    const get = (h: string) => cells[headerIdx.get(h) ?? -1] ?? "";
    const values: Record<string, unknown> = {};
    const custom: Record<string, unknown> = {};
    const errors: string[] = [];
    let sfId: string | null = null;
    let hsId: string | null = null;

    for (const [header, target] of Object.entries(input.mapping)) {
      if (!target) continue;
      const raw = get(header);
      if (target === "sf_id") {
        sfId = raw.trim() || null;
        continue;
      }
      if (target === "hs_object_id") {
        hsId = raw.trim() || null;
        continue;
      }
      if (target === OWNER_EMAIL_TARGET) {
        const owner = input.members.get(raw.trim().toLowerCase());
        if (owner) values.owner_id = owner;
        continue;
      }
      const fd = byColumn.get(target);
      if (!fd) continue;
      if (fd.type === "user") {
        // Owner columns hold ids or emails; only CRM members can own records.
        const owner = input.members.get(raw.trim().toLowerCase());
        if (owner) values[fd.column] = owner;
        continue;
      }
      if (fd.type === "lookup") {
        const v = raw.trim();
        if (!v || !fd.lookup) continue;
        const idx = input.lookups[fd.lookup];
        const id =
          idx?.bySfId.get(v) ??
          idx?.byHsId.get(v) ??
          idx?.byTitle.get(v.toLowerCase());
        if (id) values[fd.column] = id;
        else
          errors.push(
            `${fd.label} "${v}" doesn't match a ${CRM_OBJECTS[fd.lookup].label.toLowerCase()}.`,
          );
        continue;
      }
      const c = coerce(fd, raw);
      if ("error" in c) {
        errors.push(c.error);
        continue;
      }
      if (fd.type === "picklist" && typeof c.value === "string") {
        const allowed = fd.picklistField
          ? input.picklists[fd.column]
          : fd.options
            ? new Set(fd.options)
            : undefined;
        if (allowed && !allowed.has(c.value)) {
          unknown.set(`${fd.column}\u0000${c.value}`, {
            field: fd.column,
            value: c.value,
          });
          errors.push(
            `${fd.label} "${c.value}" isn't a ${fd.label} value in this workspace.`,
          );
          continue;
        }
      }
      (fd.custom ? custom : values)[fd.column] = c.value;
    }

    const titleCol = def.titleField;
    const titleValue = values[titleCol];
    const title =
      typeof titleValue === "string"
        ? titleValue
        : [values.first_name, values.last_name]
            .filter((x) => typeof x === "string" && x)
            .join(" ") || "(empty)";

    const ext = sfId ? `sf:${sfId}` : hsId ? `hs:${hsId}` : null;
    if (ext) {
      const prev = seenExternal.get(ext);
      if (prev !== undefined) {
        plan.skipped.push({
          row: rowNo,
          title,
          reason: `${sfId ? "Salesforce" : "HubSpot"} Id ${sfId ?? hsId} is also in row ${prev}.`,
        });
        return;
      }
      seenExternal.set(ext, rowNo);
    }
    if (errors.length) {
      plan.skipped.push({ row: rowNo, title, reason: errors.join(" ") });
      return;
    }

    let id: string | undefined;
    if (input.matchBy !== "none") {
      id =
        (sfId ? input.existing.bySfId.get(sfId) : undefined) ??
        (hsId ? input.existing.byHsId.get(hsId) : undefined);
      if (!id && input.matchBy === "external_id_then_key") {
        const email =
          typeof values.email === "string" ? values.email.toLowerCase() : null;
        id =
          (email ? input.existing.byEmail.get(email) : undefined) ??
          input.existing.byTitle.get(title.toLowerCase());
      }
    }
    if (sfId) values.sf_id = sfId;
    if (hsId) values.hs_object_id = hsId;

    const check = (id ? updateSchema : createSchema).safeParse({
      ...values,
      ...custom,
    });
    if (!check.success) {
      const reason = check.error.issues.map((iss) => iss.message).join(" ");
      plan.skipped.push({ row: rowNo, title, reason });
      return;
    }
    if (!id && values.owner_id === undefined)
      values.owner_id = input.defaultOwnerId;
    const planned: PlannedRow = {
      row: rowNo,
      action: id ? "update" : "create",
      id,
      title,
      values,
      custom,
    };
    (id ? plan.update : plan.create).push(planned);
  });
  plan.unknownValues = [...unknown.values()];
  return plan;
}

/** Objects this object's lookups reference (to prefetch indexes). */
export function referencedObjects(fields: readonly FieldDef[]): CrmObjectKey[] {
  return [
    ...new Set(
      fields
        .map((f) => (f.type === "lookup" ? f.lookup : undefined))
        .filter((o): o is CrmObjectKey => o !== undefined),
    ),
  ];
}
