import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";

type Db = SupabaseClient<Database>;

/** How long dedupe handles and daily send counters are kept. */
export const CHANNEL_BOOKKEEPING_DAYS = 7;

export interface PurgeReport {
  processedInbound: boolean;
  outboundCounters: boolean;
  codes: boolean;
}

/**
 * Channel bookkeeping only matters for a short window: a webhook retry arrives
 * within hours, and the daily quota reads today's counter. Without a purge both
 * tables grow by a row per inbound message / sender per day, forever. Expired
 * link and confirmation codes go too. Best
 * effort — a failed delete is retried on the next run.
 */
export async function purgeChannelBookkeeping(
  db: Db,
  now = new Date(),
): Promise<PurgeReport> {
  const cutoff = new Date(
    now.getTime() - CHANNEL_BOOKKEEPING_DAYS * 24 * 60 * 60 * 1000,
  );
  const inbound = await db
    .from("mod_chat_processed_inbound")
    .delete()
    .lt("received_at", cutoff.toISOString());
  const counters = await db
    .from("mod_chat_outbound_counters")
    .delete()
    .lt("day", cutoff.toISOString().slice(0, 10));
  // Link and confirmation codes last 10 minutes; keep a week for support.
  const codes = await db
    .from("mod_chat_channel_codes")
    .delete()
    .lt("expires_at", cutoff.toISOString());
  const held = await db
    .from("mod_chat_pending_tool_calls")
    .delete()
    .lt("expires_at", cutoff.toISOString());
  return {
    processedInbound: !inbound.error,
    outboundCounters: !counters.error,
    codes: !codes.error && !held.error,
  };
}
