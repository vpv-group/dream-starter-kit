/** CSV writing/reading shared by export, import and tests (RFC 4180). */
import type { FieldDef } from "../registry";
import { str } from "./format";

export type CsvFormat = "salesforce" | "hubspot" | "dream";

/**
 * Quote a cell. Cells starting with = + - @ (or tab/CR) are prefixed with a
 * single quote so spreadsheets don't execute them as formulas.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = str(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function headerFor(fd: FieldDef, format: CsvFormat): string | null {
  if (format === "salesforce") return fd.sfApiName;
  if (format === "hubspot") return fd.hubspot ?? null;
  return fd.column;
}

/** Rows → CSV text. Salesforce headers use API names; `Id` is sf_id or the Dream id. */
export function toCsv(
  rows: readonly Record<string, unknown>[],
  fields: readonly FieldDef[],
  format: CsvFormat = "salesforce",
): string {
  const cols = fields
    .map((fd) => ({ fd, header: headerFor(fd, format) }))
    .filter((c): c is { fd: FieldDef; header: string } => c.header !== null)
    // Salesforce WhoId/WhatId/ParentId appear once per row: keep the first set value.
    .filter(
      (c, i, all) =>
        all.findIndex((x) => x.header === c.header) === i ||
        format !== "salesforce",
    );
  const headers = [
    format === "salesforce" ? "Id" : "id",
    ...new Set(cols.map((c) => c.header)),
  ];
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    const custom = (row.custom_fields ?? {}) as Record<string, unknown>;
    const out: unknown[] = [
      format === "salesforce" ? (row.sf_id ?? row.id) : row.id,
    ];
    for (const h of headers.slice(1)) {
      const matching = cols.filter((c) => c.header === h);
      let v: unknown = null;
      for (const { fd } of matching) {
        const val = fd.custom ? custom[fd.column] : row[fd.column];
        if (val !== null && val !== undefined && val !== "") {
          v = val;
          break;
        }
      }
      out.push(v);
    }
    lines.push(out.map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

/** Parse CSV text into rows of strings (handles quotes, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Trigger a browser download (web only). */
export function downloadText(
  filename: string,
  text: string,
  type = "text/csv;charset=utf-8",
) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
