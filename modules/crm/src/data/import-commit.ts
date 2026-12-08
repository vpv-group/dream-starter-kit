/**
 * Import commit (shared by the browser wizard and the MCP `crm_import`
 * tool): index existing records, build the plan from parsed rows, and write
 * it through the caller's RLS client. No React; `src/hooks/use-import.ts`
 * re-exports it for the web UI.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { CrmObjectKey, FieldDef } from "../registry";
import type { CrmDb } from "./db";
import type {
  ExistingIndex,
  ImportPlan,
  LookupIndex,
  MapTarget,
  MatchBy,
} from "./import";
import { CRM_OBJECTS } from "../registry";
import { errorMessage } from "./db";
import { planImport, referencedObjects } from "./import";

const PAGE = 1000;

type Row = Record<string, unknown> & { id: string };

async function pageAll(
  db: SupabaseClient,
  table: string,
  columns: string,
  scope: string,
): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from(table)
      .select(columns)
      .eq("scope_id", scope)
      .is("deleted_at", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = data as unknown as Row[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

const s = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Index an object's records by Salesforce id, HubSpot id, title and email. */
export async function fetchIndex(
  crm: CrmDb,
  object: CrmObjectKey,
  scope: string,
): Promise<ExistingIndex> {
  const db = crm as unknown as SupabaseClient;
  const def = CRM_OBJECTS[object];
  const hasEmail = def.fields.some((f) => f.column === "email");
  const cols = [
    "id",
    def.titleField,
    "sf_id",
    "hs_object_id",
    hasEmail ? "email" : null,
  ]
    .filter(Boolean)
    .join(", ");
  const rows = await pageAll(db, def.table, cols, scope);
  const idx: ExistingIndex = {
    bySfId: new Map(),
    byHsId: new Map(),
    byTitle: new Map(),
    byEmail: new Map(),
  };
  for (const r of rows) {
    const sf = s(r.sf_id);
    const hs = s(r.hs_object_id);
    const title = s(r[def.titleField]);
    const email = s(r.email);
    if (sf) idx.bySfId.set(sf, r.id);
    if (hs) idx.byHsId.set(hs, r.id);
    if (title && !idx.byTitle.has(title.toLowerCase()))
      idx.byTitle.set(title.toLowerCase(), r.id);
    if (email && !idx.byEmail.has(email.toLowerCase()))
      idx.byEmail.set(email.toLowerCase(), r.id);
  }
  return idx;
}

export async function fetchLookupIndex(
  crm: CrmDb,
  object: CrmObjectKey,
  scope: string,
): Promise<LookupIndex> {
  const { bySfId, byHsId, byTitle } = await fetchIndex(crm, object, scope);
  return { bySfId, byHsId, byTitle };
}

export interface CommitResult {
  created: number;
  updated: number;
  failed: { row: number; title: string; reason: string }[];
}

/**
 * Write a plan through the caller's RLS client: inserts in batches of 200,
 * updates 10 at a time. Each failing batch is retried row by row so one bad
 * row doesn't sink the rest.
 */
export async function commitPlan(
  crm: CrmDb,
  object: CrmObjectKey,
  orgId: string,
  plan: ImportPlan,
  onProgress?: (done: number, total: number) => void,
): Promise<CommitResult> {
  const db = crm as unknown as SupabaseClient;
  const table = CRM_OBJECTS[object].table;
  const total = plan.create.length + plan.update.length;
  const result: CommitResult = { created: 0, updated: 0, failed: [] };
  let done = 0;
  const toRow = (p: ImportPlan["create"][number]) => ({
    ...p.values,
    ...(Object.keys(p.custom).length ? { custom_fields: p.custom } : {}),
    scope_id: orgId,
  });

  for (let i = 0; i < plan.create.length; i += 200) {
    const batch = plan.create.slice(i, i + 200);
    const { error } = await db.from(table).insert(batch.map(toRow));
    if (!error) result.created += batch.length;
    else {
      for (const p of batch) {
        const r = await db.from(table).insert(toRow(p));
        if (r.error)
          result.failed.push({
            row: p.row,
            title: p.title,
            reason: r.error.message,
          });
        else result.created += 1;
      }
    }
    done += batch.length;
    onProgress?.(done, total);
  }

  for (let i = 0; i < plan.update.length; i += 10) {
    const batch = plan.update.slice(i, i + 10);
    await Promise.all(
      batch.map(async (p) => {
        const values: Record<string, unknown> = { ...p.values };
        if (Object.keys(p.custom).length) {
          const cur = await db
            .from(table)
            .select("custom_fields")
            .eq("id", p.id ?? "")
            .single();
          const prev =
            (cur.data as { custom_fields?: Record<string, unknown> } | null)
              ?.custom_fields ?? {};
          values.custom_fields = { ...prev, ...p.custom };
        }
        const r = await db
          .from(table)
          .update(values)
          .eq("id", p.id ?? "");
        if (r.error)
          result.failed.push({
            row: p.row,
            title: p.title,
            reason: r.error.message,
          });
        else result.updated += 1;
      }),
    );
    done += batch.length;
    onProgress?.(done, total);
  }

  try {
    await crm.rpc("mod_crm_audit", {
      _scope: orgId,
      _action: "import",
      _object: object,
      _details: {
        created: result.created,
        updated: result.updated,
        skipped: plan.skipped.length,
        failed: result.failed.length,
      },
    });
  } catch (err) {
    console.warn("[crm] audit failed", errorMessage(err));
  }
  return result;
}

/** A CRM member as the import needs it (email → owner). */
export interface ImportMember {
  user_id: string;
  email: string | null;
}

/**
 * Plan an import: index existing records and every object the fields look
 * up, then run `planImport` with the CRM's active picklist values and its
 * members. Reads only (through the caller's RLS client).
 */
export async function prepareImportPlan(
  crm: CrmDb,
  input: {
    object: CrmObjectKey;
    scope: string;
    headers: string[];
    rows: string[][];
    mapping: Record<string, MapTarget>;
    fields: FieldDef[];
    /** Active values of one of the object's picklists (by picklist field). */
    picklistValues: (picklistField: string) => string[];
    members: readonly ImportMember[];
    matchBy: MatchBy;
    defaultOwnerId: string;
  },
): Promise<ImportPlan> {
  const refs = referencedObjects(input.fields);
  const [existing, ...lookupList] = await Promise.all([
    fetchIndex(crm, input.object, input.scope),
    ...refs.map((o) => fetchLookupIndex(crm, o, input.scope)),
  ]);
  const lookups = Object.fromEntries(refs.map((o, i) => [o, lookupList[i]]));
  const picklists: Record<string, Set<string>> = {};
  for (const f of input.fields)
    if (f.picklistField)
      picklists[f.column] = new Set(input.picklistValues(f.picklistField));
  const members = new Map<string, string>();
  for (const m of input.members) {
    if (m.email) members.set(m.email.toLowerCase(), m.user_id);
    members.set(m.user_id, m.user_id);
  }
  return planImport({
    object: input.object,
    headers: input.headers,
    rows: input.rows,
    mapping: input.mapping,
    fields: input.fields,
    picklists,
    existing: existing,
    lookups,
    members,
    matchBy: input.matchBy,
    defaultOwnerId: input.defaultOwnerId,
  });
}
