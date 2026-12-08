/**
 * "Export everything" (pure): the whole CRM as CSV files in Salesforce Data
 * Import format plus the Dream-only tables, ready to zip. The reverse of the
 * import wizard — every object file re-maps through `autoMap` unchanged.
 */
import type { CrmObjectKey, FieldDef } from "../registry";
import { CRM_OBJECTS } from "../registry";
import { csvCell } from "./csv";

export const EXPORT_OBJECTS: CrmObjectKey[] = [
  "account",
  "contact",
  "lead",
  "opportunity",
  "case",
  "task",
  "event",
  "note",
];

export type Row = Record<string, unknown> & { id: string };

export interface ExportInput {
  /** Records per object (soft-deleted rows excluded by the caller). */
  records: Partial<Record<CrmObjectKey, Row[]>>;
  /** Fields per object (standard + custom). */
  fields: Partial<Record<CrmObjectKey, FieldDef[]>>;
  /** user id → email, for owner columns. */
  memberEmails: Map<string, string>;
  /** Extra Dream tables, exported column-for-column. */
  tables: Record<string, Row[]>;
  exportedAt: string;
  workspace: { name: string; currency: string };
}

/** The Id a record is exported under: its Salesforce Id when it has one. */
export function exportId(row: Row): string {
  return typeof row.sf_id === "string" && row.sf_id ? row.sf_id : row.id;
}

function line(cells: unknown[]): string {
  return cells.map(csvCell).join(",");
}

/** One object → CSV with Salesforce API-name headers. */
export function objectCsv(
  object: CrmObjectKey,
  rows: Row[],
  fields: FieldDef[],
  idOf: (o: CrmObjectKey, id: string) => string,
  emails: Map<string, string>,
): string {
  // Polymorphic Who/What/Parent columns are written once, from the first set value.
  const cols: { header: string; fields: FieldDef[] }[] = [];
  for (const fd of fields) {
    if (fd.readOnly && fd.column !== "owner_id") continue;
    const existing = cols.find((c) => c.header === fd.sfApiName);
    if (existing) existing.fields.push(fd);
    else cols.push({ header: fd.sfApiName, fields: [fd] });
  }
  const headers = [
    "Id",
    ...cols.map((c) => c.header),
    "OwnerEmail",
    "HubSpotId",
  ];
  const out = [line(headers)];
  for (const r of rows) {
    const custom = (r.custom_fields ?? {}) as Record<string, unknown>;
    const cells: unknown[] = [exportId(r)];
    for (const c of cols) {
      let v: unknown = null;
      for (const fd of c.fields) {
        const raw = fd.custom ? custom[fd.column] : r[fd.column];
        if (raw === null || raw === undefined || raw === "") continue;
        v =
          fd.type === "lookup" && fd.lookup && typeof raw === "string"
            ? idOf(fd.lookup, raw)
            : Array.isArray(raw)
              ? raw.join(";")
              : raw;
        break;
      }
      cells.push(v);
    }
    cells.push(
      typeof r.owner_id === "string" ? (emails.get(r.owner_id) ?? "") : "",
    );
    cells.push(r.hs_object_id ?? "");
    out.push(line(cells));
  }
  void object;
  return `${out.join("\r\n")}\r\n`;
}

/** A Dream table exported as-is (column names as headers). */
export function tableCsv(rows: Row[]): string {
  if (rows.length === 0) return "";
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return `${[line(headers), ...rows.map((r) => line(headers.map((h) => r[h])))].join("\r\n")}\r\n`;
}

/** Path → file contents for the export zip. */
export function buildExportFiles(input: ExportInput): Record<string, string> {
  const ids = new Map<string, string>();
  for (const o of EXPORT_OBJECTS)
    for (const r of input.records[o] ?? [])
      ids.set(`${o}:${r.id}`, exportId(r));
  const idOf = (o: CrmObjectKey, id: string) => ids.get(`${o}:${id}`) ?? id;

  const files: Record<string, string> = {};
  const counts: Record<string, number> = {};
  for (const o of EXPORT_OBJECTS) {
    const rows = input.records[o] ?? [];
    const name = `${CRM_OBJECTS[o].sfObject}.csv`;
    files[name] = objectCsv(
      o,
      rows,
      input.fields[o] ?? [...CRM_OBJECTS[o].fields],
      idOf,
      input.memberEmails,
    );
    counts[name] = rows.length;
  }
  for (const [name, rows] of Object.entries(input.tables)) {
    const csv = tableCsv(rows);
    if (csv) {
      files[`dream/${name}.csv`] = csv;
      counts[`dream/${name}.csv`] = rows.length;
    }
  }
  files["manifest.json"] = `${JSON.stringify(
    {
      format: "dream-crm-export/1",
      exported_at: input.exportedAt,
      workspace: input.workspace,
      files: counts,
      notes: [
        "Object files use Salesforce API names as headers and can be loaded with Salesforce Data Import Wizard / Data Loader, or re-imported into Dream CRM (format: Salesforce).",
        "Id is the record's Salesforce Id when it came from Salesforce, otherwise its Dream id. Lookup columns (AccountId, WhoId, …) use the same Ids.",
        "Custom fields keep their __c API names. OwnerEmail maps owners by email on import; HubSpotId holds the HubSpot record ID when known.",
        "dream/*.csv hold Dream-only data: associations, timeline events, field history, logged emails, picklists and custom-field definitions.",
      ],
    },
    null,
    2,
  )}\n`;
  return files;
}
