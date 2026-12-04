import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";
import type { ModPublicRouteTable } from "@acme/mod-kit/server";
import { isCronRequest } from "@acme/mod-kit/cron";
import { notify } from "@acme/mod-notifications/server";

/** Reminders delivered per run (Supabase Cron calls this every minute). */
const BATCH = 100;

/** Delivery attempts before a reminder is marked failed (mod_reminders_claim). */
export const MAX_ATTEMPTS = 5;

/** Finished reminders (sent, canceled, failed) are deleted after this long. */
export const RETENTION_DAYS = 90;

function serviceClient(): SupabaseClient<Database> {
  const url =
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  // SUPABASE_SECRET_KEY: Vercel's Supabase Marketplace name for it.
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SECRET_KEY ??
    "";
  if (!url || !key) {
    throw new Error("reminders: SUPABASE_SERVICE_ROLE_KEY is not set");
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface ProcessResult {
  claimed: number;
  sent: number;
  /** Deliveries that threw this run (retried unless out of attempts). */
  failed: number;
  /** Reminders that used their last attempt and are now 'failed'. */
  gaveUp: number;
}

/**
 * Deliver due reminders: claim a bounded batch (`for update skip locked`, so
 * overlapping runs never share a reminder), notify each owner through the
 * notifications module (in-app + push), then mark the batch sent. A crash
 * leaves rows 'processing'; the claim re-offers them after 10 minutes (up to
 * MAX_ATTEMPTS). A reminder whose last attempt fails is marked 'failed'. The
 * dedupe key makes a retried delivery a no-op.
 *
 * The 'email' channel isn't delivered (the kit's mailer lives in the host
 * app, which modules can't import), so it gets the in-app notification only;
 * the UI no longer offers it.
 */
export async function processDueReminders(
  db: SupabaseClient<Database>,
  notifyImpl: typeof notify = notify,
): Promise<ProcessResult> {
  const { data: claimed, error } = await db.rpc("mod_reminders_claim", {
    _limit: BATCH,
  });
  if (error) throw new Error(`reminders claim: ${error.message}`);

  // The claim returns only what it needs to route; the text comes separately.
  const texts = new Map<
    string,
    { title: string | null; body: string | null }
  >();
  if (claimed.length > 0) {
    const { data: rows, error: textError } = await db
      .from("mod_reminders")
      .select("id, title, body")
      .in(
        "id",
        claimed.map((r) => r.id),
      );
    if (textError) throw new Error(`reminders text: ${textError.message}`);
    for (const row of rows) texts.set(row.id, row);
  }

  const sentIds: string[] = [];
  const gaveUpIds: string[] = [];
  let failed = 0;
  for (const reminder of claimed) {
    try {
      await notifyImpl(db, {
        userId: reminder.user_id,
        category: "reminders.due",
        title: texts.get(reminder.id)?.title ?? "Reminder",
        body: texts.get(reminder.id)?.body ?? "You have a reminder due.",
        url: "/a/reminders",
        channels: reminder.channel === "push" ? ["in_app", "push"] : ["in_app"],
        dedupeKey: `reminder:${reminder.id}`,
        sourceModule: "reminders",
      });
      sentIds.push(reminder.id);
    } catch {
      failed++;
      // Otherwise left 'processing': the claim re-offers it after the stale
      // window.
      if (reminder.attempts >= MAX_ATTEMPTS) gaveUpIds.push(reminder.id);
    }
  }

  if (gaveUpIds.length > 0) {
    const { error: failError } = await db
      .from("mod_reminders")
      .update({ status: "failed" })
      .in("id", gaveUpIds);
    if (failError)
      throw new Error(`reminders mark failed: ${failError.message}`);
  }

  if (sentIds.length > 0) {
    const { error: markError } = await db
      .from("mod_reminders")
      .update({ status: "sent" })
      .in("id", sentIds);
    if (markError) throw new Error(`reminders mark sent: ${markError.message}`);
  }
  return {
    claimed: claimed.length,
    sent: sentIds.length,
    failed,
    gaveUp: gaveUpIds.length,
  };
}

/** Delete finished reminders older than RETENTION_DAYS. Returns how many. */
export async function purgeFinishedReminders(
  db: SupabaseClient<Database>,
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000);
  const { data, error } = await db
    .from("mod_reminders")
    .delete()
    .in("status", ["sent", "canceled", "failed"])
    .lt("due_at", cutoff.toISOString())
    .select("id");
  if (error) throw new Error(`reminders purge: ${error.message}`);
  return data.length;
}

/**
 * Public (session-less) routes, served at /api/mod/reminders/*. The cron
 * route is called by Supabase Cron every minute (registered in
 * supabase/migrations/004_schedule.sql) with the kit's cron bearer secret.
 */
export const publicRoutes: ModPublicRouteTable = {
  "GET /cron/process": async (req) => {
    if (!isCronRequest(req)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    const db = serviceClient();
    const result = await processDueReminders(db);
    const purged = await purgeFinishedReminders(db);
    return Response.json({ ...result, purged });
  },
};
