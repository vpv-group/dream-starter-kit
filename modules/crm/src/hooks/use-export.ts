"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { strToU8, zipSync } from "fflate";

import type { Row } from "../data/export";
import type {
  CrmObjectKey,
  CustomFieldDefinition,
  FieldDef,
} from "../registry";
import type { CrmDb, Member } from "./use-crm";
import { buildExportFiles, EXPORT_OBJECTS } from "../data/export";
import { CRM_OBJECTS, mergeCustomFields } from "../registry";
import { messageOf } from "./use-crm";

const PAGE = 1000;

/** Dream-only tables included under dream/ in the zip. */
const DREAM_TABLES = [
  "associations",
  "activity_relations",
  "activity_events",
  "field_history",
  "email_messages",
  "picklist_values",
  "pipelines",
  "field_definitions",
] as const;

async function readAll(
  db: SupabaseClient,
  table: string,
  opts: { skipDeleted: boolean; scope: string },
): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db
      .from(table)
      .select("*")
      .eq("scope_id", opts.scope)
      .order("id")
      .range(from, from + PAGE - 1);
    if (opts.skipDeleted) q = q.is("deleted_at", null);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    const rows = data as unknown as Row[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export interface ExportResult {
  zip: Uint8Array;
  counts: Record<string, number>;
}

/**
 * Read the whole CRM through the admin's RLS session and zip it. Runs in
 * the browser, so nothing is staged on the server.
 */
export async function exportEverything(
  crm: CrmDb,
  opts: {
    orgId: string;
    workspaceName: string;
    currency: string;
    fieldDefinitions: CustomFieldDefinition[];
    members: Member[];
    onProgress: (step: string, done: number, total: number) => void;
  },
): Promise<ExportResult> {
  const db = crm as unknown as SupabaseClient;
  const total = EXPORT_OBJECTS.length + DREAM_TABLES.length;
  let done = 0;
  const records: Partial<Record<CrmObjectKey, Row[]>> = {};
  const fields: Partial<Record<CrmObjectKey, FieldDef[]>> = {};
  for (const o of EXPORT_OBJECTS) {
    opts.onProgress(CRM_OBJECTS[o].plural, done, total);
    records[o] = await readAll(db, CRM_OBJECTS[o].table, {
      skipDeleted: true,
      scope: opts.orgId,
    });
    fields[o] = mergeCustomFields(o, opts.fieldDefinitions);
    done += 1;
  }
  const tables: Record<string, Row[]> = {};
  for (const t of DREAM_TABLES) {
    opts.onProgress(t.replace(/_/g, " "), done, total);
    tables[t] = await readAll(db, `mod_crm_${t}`, {
      skipDeleted: t === "email_messages",
      scope: opts.orgId,
    });
    done += 1;
  }
  opts.onProgress("Zipping", done, total);
  const files = buildExportFiles({
    records,
    fields,
    tables,
    memberEmails: new Map(
      opts.members
        .filter((m) => m.email)
        .map((m) => [m.user_id, m.email ?? ""]),
    ),
    exportedAt: new Date().toISOString(),
    workspace: { name: opts.workspaceName, currency: opts.currency },
  });
  const zip = zipSync(
    Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])),
    { level: 6 },
  );
  const counts = Object.fromEntries([
    ...EXPORT_OBJECTS.map((o) => [
      CRM_OBJECTS[o].sfObject,
      records[o]?.length ?? 0,
    ]),
    ...DREAM_TABLES.map((t) => [t, tables[t]?.length ?? 0]),
  ]) as Record<string, number>;

  try {
    await crm.rpc("mod_crm_audit", {
      _scope: opts.orgId,
      _action: "export.all",
      _details: counts,
    });
  } catch (err) {
    console.warn("[crm] audit failed", messageOf(err));
  }
  return { zip, counts };
}

export function downloadBytes(
  filename: string,
  bytes: Uint8Array,
  type = "application/zip",
) {
  const blob = new Blob([bytes as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
