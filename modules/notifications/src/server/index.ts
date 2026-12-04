import "server-only";

import type { ModRouteTable } from "@acme/mod-kit/server";

import { EXPO_PUSH_URL } from "./notify";

export type {
  EmailPayload,
  NotificationAudience,
  NotificationCategory,
  NotificationChannel,
  NotificationEntity,
  NotificationPayload,
  PushPayload,
} from "../contract";
export {
  CATEGORY_KEY_RE,
  defineNotificationCategories,
  isSafeNotificationUrl,
  NOTIFICATION_CHANNELS,
} from "../contract";

export type { NotifyInput } from "./row";
export { toNotificationRow, wantsPush } from "./row";
export { notify } from "./notify";

/**
 * Module API routes, served via the host dispatcher at
 * /api/mod/notifications/* — already authenticated (cookie or Bearer) and
 * rate-limited before a handler runs.
 */
export const routes: ModRouteTable = {
  /** Send a test push to all of the caller's registered devices. */
  "POST /push-test": async (_req, ctx) => {
    const { data: tokens } = await ctx.supabase
      .from("mod_notifications_push_tokens")
      .select("token");
    if (!tokens || tokens.length === 0) {
      return Response.json(
        { error: "No registered devices (open the app on a dev build first)" },
        { status: 404 },
      );
    }

    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        tokens.map((t) => ({
          to: t.token,
          title: "Dream",
          body: "🎉 Test notification",
          sound: "default",
        })),
      ),
    });
    const result: unknown = await res.json();

    return Response.json({ sent: tokens.length, result });
  },
};
