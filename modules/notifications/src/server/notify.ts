import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";

import type { NotificationChannel } from "../contract";
import type { NotifyInput } from "./row";
import { NOTIFICATION_CHANNELS } from "../contract";
import { toNotificationRow, wantsPush } from "./row";

export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

/**
 * The registered category's default channels, or null when the category isn't
 * registered. Unregistered categories are a producer bug (a typo would
 * otherwise deliver with the wrong defaults), so notify() refuses them.
 */
async function categoryDefaults(
  db: SupabaseClient<Database>,
  category: string,
): Promise<NotificationChannel[] | null> {
  const { data, error } = await db
    .from("mod_notifications_categories")
    .select("default_channels")
    .eq("key", category)
    .maybeSingle();
  if (error) {
    throw new Error(`notify: category lookup failed — ${error.message}`);
  }
  if (!data) return null;
  return data.default_channels.filter((c): c is NotificationChannel =>
    (NOTIFICATION_CHANNELS as readonly string[]).includes(c),
  );
}

/**
 * The notifications SERVICE: record a notification and deliver it on the
 * channels this module supports today (in-app feed + Expo push). Channels it
 * doesn't deliver yet (email, web push) are stored with their `payload`
 * renderings and go out once those channels ship — producers don't change.
 *
 * The category must be registered (`mod_notifications_register_category`).
 * Without `channels`, the category's `default_channels` decide whether a push
 * goes out. A failed push never throws: the in-app row is already saved, so a
 * caller that retried would only duplicate it.
 *
 * `db` is either the caller's RLS-scoped client (self-notifications — RLS
 * permits writing your own rows) or the service-role client (notifying other
 * users). SQL producers use the equivalent `mod_notifications_emit(...)`.
 *
 * Returns the new notification's id, or null when `dedupeKey` was already
 * used for this user (nothing is inserted or pushed again).
 */
export async function notify(
  db: SupabaseClient<Database>,
  input: NotifyInput,
): Promise<string | null> {
  const row = toNotificationRow(input);
  const category = row.category;
  if (!category) throw new Error("notify: category is required");
  const defaults = await categoryDefaults(db, category);
  if (!defaults) {
    throw new Error(
      `notify: category ${JSON.stringify(category)} is not registered`,
    );
  }
  const { data: inserted, error } = await db
    .from("mod_notifications")
    .insert(row)
    .select("id")
    .maybeSingle();
  if (error) {
    // 23505 = unique violation on (user_id, dedupe_key): already notified.
    if (error.code === "23505" && input.dedupeKey) return null;
    throw new Error(`notify: insert failed — ${error.message}`);
  }
  const id = inserted?.id ?? null;
  if (!wantsPush(input, defaults)) return id;

  try {
    await pushToDevices(db, input, category, id);
  } catch (err) {
    console.warn(
      `[notifications] push for ${category} failed; the notification is saved`,
      err,
    );
  }
  return id;
}

async function pushToDevices(
  db: SupabaseClient<Database>,
  input: NotifyInput,
  category: string,
  id: string | null,
): Promise<void> {
  const { data: tokens } = await db
    .from("mod_notifications_push_tokens")
    .select("token")
    .eq("user_id", input.userId);
  if (!tokens || tokens.length === 0) return;

  const push = input.payload?.push;
  const res = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      tokens.map((t) => ({
        to: t.token,
        title: push?.title ?? input.title ?? category,
        body: push?.body ?? input.body,
        sound: "default",
        ...(push?.threadId ? { threadId: push.threadId } : {}),
        // The app opens this on tap (deep link).
        data: { url: input.url ?? null, notificationId: id },
      })),
    ),
  });
  if (!res.ok) {
    throw new Error(`Expo push answered ${res.status}`);
  }
}
