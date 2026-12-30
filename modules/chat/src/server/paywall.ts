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

/**
 * Start of the current calendar period in UTC; null for lifetime. Rolling
 * Hours has no calendar start (see `rollingMeter`).
 */
export function periodStart(
  period: Exclude<MeteredPeriod, "rolling">,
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
  rolling: "right now",
};

const HOUR_MS = 60 * 60 * 1000;
export const WEEK_HOURS = 7 * 24;
/** The most message times one rolling check reads. */
const ROLLING_READ_CAP = 2000;

/** What the meter says: messages that count now, and when one frees up. */
export interface MeterState {
  used: number;
  /** Rolling Hours, at the limit: when the next message frees up (ISO). */
  renewsAt: string | null;
}

/** One rolling window: each message counts for `hours` after it was sent. */
function rollingWindow(
  sentAt: readonly number[],
  limit: number,
  hours: number,
  now: number,
): { used: number; remaining: number; renewsAt: number | null } {
  const windowMs = hours * HOUR_MS;
  const inWindow = sentAt
    .filter((t) => Number.isFinite(t) && now - t < windowMs)
    .sort((a, b) => a - b);
  const used = inWindow.length;
  const remaining = Math.max(0, limit - used);
  // At or over the limit (staff may have lowered it): enough of the oldest
  // ones must expire to get back under it.
  const freeing = inWindow[used - limit];
  return {
    used,
    remaining,
    renewsAt:
      remaining === 0 && freeing !== undefined ? freeing + windowMs : null,
  };
}

/**
 * Rolling Hours: the window and, when set, the 7-day cap, both at once.
 * `used` is counted against `meteredLimit`, so `decidePaywall` reads the
 * tighter of the two; `renewsAt` is when both have room again.
 */
export function rollingMeter(
  p: Pick<
    PaywallSettings,
    "meteredLimit" | "meteredWindowHours" | "meteredWeeklyLimit"
  >,
  sentAt: readonly (string | number)[],
  now = new Date(),
): MeterState {
  const limit = Math.max(0, Math.floor(p.meteredLimit));
  const hours = Math.min(WEEK_HOURS, Math.max(1, p.meteredWindowHours));
  const weeklyLimit = Math.max(0, Math.floor(p.meteredWeeklyLimit));
  const times = sentAt.map((t) =>
    typeof t === "number" ? t : new Date(t).getTime(),
  );
  const window = rollingWindow(times, limit, hours, now.getTime());
  if (weeklyLimit === 0) {
    return {
      used: window.used,
      renewsAt:
        window.renewsAt === null
          ? null
          : new Date(window.renewsAt).toISOString(),
    };
  }
  const week = rollingWindow(times, weeklyLimit, WEEK_HOURS, now.getTime());
  const remaining = Math.min(window.remaining, week.remaining);
  const blocking = [window, week]
    .filter((w) => w.remaining === 0)
    .map((w) => w.renewsAt)
    .filter((t): t is number => t !== null);
  return {
    used: limit - remaining,
    renewsAt:
      remaining === 0 && blocking.length > 0
        ? new Date(Math.max(...blocking)).toISOString()
        : null,
  };
}

/** How far back a rolling check reads message times. */
function rollingSince(p: PaywallSettings, now = new Date()): string {
  const hours =
    p.meteredWeeklyLimit > 0
      ? WEEK_HOURS
      : Math.min(WEEK_HOURS, Math.max(1, p.meteredWindowHours));
  return new Date(now.getTime() - hours * HOUR_MS).toISOString();
}

/**
 * Messages the member sent that count now. RLS scopes it to their own
 * threads (in-app and linked channels).
 */
export async function messagesUsed(
  db: Db,
  p: PaywallSettings,
): Promise<MeterState> {
  if (p.meteredPeriod === "rolling") {
    const { data } = await db
      .from("mod_chat_messages")
      .select("created_at")
      .eq("role", "user")
      .gte("created_at", rollingSince(p))
      .order("created_at", { ascending: false })
      .limit(ROLLING_READ_CAP);
    return rollingMeter(
      p,
      (data ?? []).map((r) => r.created_at),
    );
  }
  let q = db
    .from("mod_chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("role", "user");
  const start = periodStart(p.meteredPeriod);
  if (start) q = q.gte("created_at", start.toISOString());
  const { count } = await q;
  return { used: count ?? 0, renewsAt: null };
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
  p: PaywallSettings,
): Promise<MeterState> {
  const rolling = p.meteredPeriod === "rolling";
  const join =
    "mod_chat_threads!mod_chat_messages_thread_id_fkey!inner(user_id)";
  let q = rolling
    ? db.from("mod_chat_messages").select(`created_at, ${join}`)
    : db
        .from("mod_chat_messages")
        .select(`id, ${join}`, { count: "exact", head: true });
  q = q.eq("role", "user");
  q = contact.userId
    ? q.eq("mod_chat_threads.user_id", contact.userId)
    : q
        .eq("mod_chat_threads.channel", contact.channel)
        .eq("mod_chat_threads.contact_key", contact.contactKey);
  if (rolling) {
    const { data } = await q
      .gte("created_at", rollingSince(p))
      .order("created_at", { ascending: false })
      .limit(ROLLING_READ_CAP);
    const rows = (data ?? []) as { created_at?: string }[];
    return rollingMeter(
      p,
      rows.map((r) => r.created_at ?? ""),
    );
  }
  const start = periodStart(
    p.meteredPeriod as Exclude<MeteredPeriod, "rolling">,
  );
  if (start) q = q.gte("created_at", start.toISOString());
  const { count } = await q;
  return { used: count ?? 0, renewsAt: null };
}

/** "in about 2 h 10 min" for a channel reply (no time zone to rely on). */
export function renewsInText(renewsAt: string, now = new Date()): string {
  const minutes = Math.max(
    1,
    Math.ceil((new Date(renewsAt).getTime() - now.getTime()) / 60_000),
  );
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h >= 24) {
    const d = Math.ceil(minutes / (24 * 60));
    return `in about ${d} ${d === 1 ? "day" : "days"}`;
  }
  if (h === 0) return `in about ${m} min`;
  return m === 0 ? `in about ${h} h` : `in about ${h} h ${m} min`;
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
  const meter = p.meteredEnabled
    ? await channelMessagesUsed(db, contact, p)
    : { used: 0, renewsAt: null };
  const decision = decidePaywall(p, viewer, meter.used);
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
  // Rolling Hours: say when they can write again.
  const message =
    decision.reason === "metered" && meter.renewsAt
      ? `${p.blockedMessage}\nYou can send more messages ${renewsInText(meter.renewsAt)}.`
      : p.blockedMessage;
  return {
    replyText:
      absolute || origin ? `${message}\n${p.ctaLabel}: ${url}` : message,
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
  /** Rolling Hours, out of messages: when the next one frees up (ISO). */
  renewsAt: string | null;
  message: string;
  cta: { label: string; url: string };
}

export async function paywallStatus(
  db: Db,
  p: PaywallSettings,
  viewer: Viewer,
): Promise<PaywallStatus> {
  const meter =
    p.meteredEnabled && !viewer.isPremium
      ? await messagesUsed(db, p)
      : { used: 0, renewsAt: null };
  const decision = decidePaywall(p, viewer, meter.used);
  return {
    ...decision,
    renewsAt: decision.reason === "metered" ? meter.renewsAt : null,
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
