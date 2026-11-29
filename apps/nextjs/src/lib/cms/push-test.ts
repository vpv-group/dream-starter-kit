import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Push Notifications → **Send Test to Me**: send what is in the form (saved
 * or not) to the signed-in staff member's own devices, and nobody else's.
 *
 * `db` is that person's own Supabase session: push tokens are read under RLS
 * (read-own), so this can't reach another user's devices. The tokens live in
 * the notifications module's table, which the kit's dispatcher also sends to
 * (packages/mcp/src/dispatch); without that module there are no devices.
 */
export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export interface TestPush {
  title: string;
  body?: string | null;
  url?: string | null;
}

export class PushTestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function sendTestPush(
  // Typed loosely: the table belongs to the notifications module.
  db: SupabaseClient,
  push: TestPush,
  fetchImpl: typeof fetch = fetch,
): Promise<{ sent: number }> {
  const { data, error } = await db
    .from("mod_notifications_push_tokens")
    .select("token");
  if (error) {
    throw new PushTestError(
      "Push notifications aren't set up on this site.",
      501,
    );
  }
  const tokens = (data as { token: string }[] | null) ?? [];
  if (tokens.length === 0) {
    throw new PushTestError(
      "No devices yet. Open the app on your phone and allow notifications, then try again.",
      404,
    );
  }
  const res = await fetchImpl(EXPO_PUSH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      tokens.map(({ token }) => ({
        to: token,
        title: push.title,
        body: push.body ?? undefined,
        sound: "default",
        data: { url: push.url ?? null, test: true },
      })),
    ),
  });
  if (!res.ok) {
    throw new PushTestError(
      `The push service refused the test (${res.status}).`,
      502,
    );
  }
  return { sent: tokens.length };
}
