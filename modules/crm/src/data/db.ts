import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../db/database.types";

/**
 * A Supabase client typed with the CRM tables. The browser's session client
 * and the MCP tools' caller client (`ctx.asCaller()`) are both this: RLS
 * applies to everything done through it.
 */
export type CrmDb = SupabaseClient<Database>;

/** Untyped access for tables chosen at runtime (registry-driven code). */
export function dynDb(db: CrmDb): SupabaseClient {
  return db;
}

/** The message of a PostgREST / Postgres / thrown error. */
export function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err)
    return String(err.message);
  return "Something went wrong";
}
