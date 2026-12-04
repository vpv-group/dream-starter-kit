import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";
import { getHostServices } from "@acme/mod-kit/server";

import type { MeteredPeriod, PaywallSettings } from "../payload/settings";
import type { Viewer } from "./knowledge/text";

type Db = SupabaseClient<Database>;

export type PaywallEventKind =
  | "blocked_hard"
  | "blocked_metered"
  | "gated_answer"
  | "cta_click"
  | "converted";

export interface PaywallDecision {
  blocked: boolean;
  reason: "hard" | "metered" | null;
  /** Free messages left this period; null when no meter applies. */
  remaining: number | null;
}

/**
 * Whether a member may send another message. Members with a paid plan are
 * never limited. The hard paywall turns everyone else away unless the
 * metered paywall still has free messages for them (a free trial); the
 * metered paywall alone stops them when the period's free messages run out.
 */
export function decidePaywall(
  p: PaywallSettings,
  viewer: Viewer,
  used: number,
): PaywallDecision {
  if (viewer.isPremium)
    return { blocked: false, reason: null, remaining: null };
  const remaining = p.meteredEnabled
    ? Math.max(0, Math.floor(p.meteredLimit) - used)
    : null;
  const meetsHard =
    !p.hardEnabled ||
    (p.hardRequires === "members" ? viewer.isLoggedIn : viewer.isPremium);
  if (!meetsHard) {
    return remaining !== null && remaining > 0
      ? { blocked: false, reason: null, remaining }
      : { blocked: true, reason: "hard", remaining };
  }
  if (remaining !== null && remaining <= 0) {
    return { blocked: true, reason: "metered", remaining: 0 };
  }
  return { blocked: false, reason: null, remaining };
}

/** Start of the current calendar period in UTC; null for lifetime. */
export function periodStart(
  period: MeteredPeriod,
  now = new Date(),
): Date | null {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  switch (period) {
    case "day":
      return new Date(Date.UTC(y, m, d));
    case "week": {
      const weekday = (now.getUTCDay() + 6) % 7; // Monday = 0
      return new Date(Date.UTC(y, m, d - weekday));
    }
    case "month":
      return new Date(Date.UTC(y, m, 1));
    case "year":
      return new Date(Date.UTC(y, 0, 1));
    case "lifetime":
      return null;
  }
}

export const PERIOD_NOUN: Record<MeteredPeriod, string> = {
  day: "today",
  week: "this week",
  month: "this month",
  year: "this year",
  lifetime: "in total",
};

/**
 * Messages the member sent in the current period. RLS scopes the count to
 * their own threads (in-app and linked channels).
 */
export async function messagesUsed(
  db: Db,
  period: MeteredPeriod,
): Promise<number> {
  let q = db
    .from("mod_chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("role", "user");
  const start = periodStart(period);
  if (start) q = q.gte("created_at", start.toISOString());
  const { count } = await q;
  return count ?? 0;
}

export interface ChannelContact {
  channel: string;
  contactKey: string;
  /** The app account the contact is linked to, if any. */
  userId: string | null;
}

/**
 * Messages a channel contact sent in the current period, counted with the
 * service-role client (a webhook has no session, so RLS can't scope it): all
 * of the linked account's threads (web, mobile and other channels), or just
 * this contact's threads while the contact is unlinked.
 */
export async function channelMessagesUsed(
  db: Db,
  contact: ChannelContact,
  period: MeteredPeriod,
): Promise<number> {
  let q = db
    .from("mod_chat_messages")
    .select(
      "id, mod_chat_threads!mod_chat_messages_thread_id_fkey!inner(user_id)",
      {
        count: "exact",
        head: true,
      },
    )
    .eq("role", "user");
  q = contact.userId
    ? q.eq("mod_chat_threads.user_id", contact.userId)
    : q
        .eq("mod_chat_threads.channel", contact.channel)
        .eq("mod_chat_threads.contact_key", contact.contactKey);
  const start = periodStart(period);
  if (start) q = q.gte("created_at", start.toISOString());
  const { count } = await q;
  return count ?? 0;
}

/**
 * The plan of a linked channel contact, from the host. Unlinked contacts have
 * no account. Null when the host can't look a plan up for a named account
 * (kit before 2.16): the caller then skips the paywall, as before. Fails
 * closed on errors.
 */
export async function contactEntitlement(
  userId: string | null,
): Promise<Viewer | null> {
  if (!userId) return { isPremium: false, isLoggedIn: false };
  const host = getHostServices();
  if (!host?.getUserEntitlement) return null;
  try {
    const result = await host.getUserEntitlement(userId);
    return { isPremium: Boolean(result.isPremium), isLoggedIn: true };
  } catch {
    return { isPremium: false, isLoggedIn: true };
  }
}

/**
 * The paywall for a message that arrived on a channel (Slack, SMS, …): the
 * same rules as the in-app chat, applied to the linked account, or to a
 * not-yet-linked contact as a signed-out visitor. Returns the reply to send
 * when the message is turned away, else null.
 */
export async function channelPaywallReply(
  db: Db,
  p: PaywallSettings,
  contact: ChannelContact,
  origin: string,
): Promise<{ replyText: string | null; viewer: Viewer | null }> {
  const viewer = await contactEntitlement(contact.userId);
  if (!viewer) return { replyText: null, viewer: null };
  if (viewer.isPremium) {
    if (contact.userId) void recordConversionIfNew(db, contact.userId);
    return { replyText: null, viewer };
  }
  if (!p.hardEnabled && !p.meteredEnabled) return { replyText: null, viewer };
  const used = p.meteredEnabled
    ? await channelMessagesUsed(db, contact, p.meteredPeriod)
    : 0;
  const decision = decidePaywall(p, viewer, used);
  if (!decision.blocked) return { replyText: null, viewer };
  if (contact.userId) {
    void recordPaywallEvent(
      db,
      contact.userId,
      decision.reason === "hard" ? "blocked_hard" : "blocked_metered",
      contact.channel,
    );
  }
  const absolute = /^https?:\/\//.test(p.ctaUrl);
  const url = absolute ? p.ctaUrl : origin + p.ctaUrl;
  return {
    replyText:
      absolute || origin
        ? `${p.blockedMessage}\n${p.ctaLabel}: ${url}`
        : p.blockedMessage,
    viewer,
  };
}

/**
 * The viewer's plan, from the host (billing's entitlement when billing is
 * installed). Fails closed: no host or an error means "not premium".
 */
export async function viewerEntitlement(db: Db): Promise<Viewer> {
  try {
    const host = getHostServices();
    const result = await host?.getViewerEntitlement?.(db);
    return {
      isPremium: Boolean(result?.isPremium),
      isLoggedIn: result?.isLoggedIn ?? true,
    };
  } catch {
    return { isPremium: false, isLoggedIn: true };
  }
}

export interface PaywallStatus extends PaywallDecision {
  isPremium: boolean;
  limit: number | null;
  period: MeteredPeriod | null;
  periodLabel: string | null;
  message: string;
  cta: { label: string; url: string };
}

export async function paywallStatus(
  db: Db,
  p: PaywallSettings,
  viewer: Viewer,
): Promise<PaywallStatus> {
  const used =
    p.meteredEnabled && !viewer.isPremium
      ? await messagesUsed(db, p.meteredPeriod)
      : 0;
  const decision = decidePaywall(p, viewer, used);
  return {
    ...decision,
    isPremium: viewer.isPremium,
    limit: p.meteredEnabled ? p.meteredLimit : null,
    period: p.meteredEnabled ? p.meteredPeriod : null,
    periodLabel: p.meteredEnabled ? PERIOD_NOUN[p.meteredPeriod] : null,
    message: p.blockedMessage,
    cta: { label: p.ctaLabel, url: p.ctaUrl },
  };
}

/** Best-effort: activity numbers must never break a chat turn. */
export async function recordPaywallEvent(
  db: Db,
  userId: string,
  kind: PaywallEventKind,
  detail?: string,
): Promise<void> {
  try {
    await db
      .from("mod_chat_paywall_events")
      .insert({ user_id: userId, kind, detail: detail?.slice(0, 500) ?? null });
  } catch {
    /* non-fatal */
  }
}

/**
 * A paid member who earlier hit the paywall counts as one conversion, once.
 */
export async function recordConversionIfNew(
  db: Db,
  userId: string,
): Promise<void> {
  try {
    const { data } = await db
      .from("mod_chat_paywall_events")
      .select("kind")
      .eq("user_id", userId)
      .in("kind", [
        "blocked_hard",
        "blocked_metered",
        "gated_answer",
        "converted",
      ])
      .limit(50);
    const kinds = new Set((data ?? []).map((r) => r.kind));
    if (kinds.size > 0 && !kinds.has("converted")) {
      await recordPaywallEvent(db, userId, "converted");
    }
  } catch {
    /* non-fatal */
  }
}
