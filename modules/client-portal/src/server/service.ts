import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "../db/database.types";

/**
 * Service-role client for the few things no user session may do: notifying
 * another user, inviting a contact, storage writes, webhooks. Server-only
 * (golden rule #2); every route decides who the caller is first.
 */
let service: SupabaseClient<Database> | null = null;

export function serviceClient(): SupabaseClient<Database> {
  const url =
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key)
    throw new Error("client-portal: SUPABASE_SERVICE_ROLE_KEY is not set");
  service ??= createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return service;
}

/** The private bucket attachments live in (created on first upload). */
export const BUCKET = "mod-client-portal";

let bucketReady = false;
export async function ensureBucket(db: SupabaseClient<Database>) {
  if (bucketReady) return;
  const { data } = await db.storage.getBucket(BUCKET);
  if (!data) {
    const { error } = await db.storage.createBucket(BUCKET, {
      public: false,
      fileSizeLimit: 25 * 1024 * 1024,
    });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  bucketReady = true;
}

export function json(status: number, body: unknown): Response {
  return Response.json(body, { status });
}

/** Constant-time string comparison for shared secrets. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
