import "server-only";

import { cache } from "react";

import { env, supabaseAnonKey } from "~/env";

/** Long enough to not slow sign-in, short enough to notice a new provider. */
const REVALIDATE_SECONDS = 60;
const TIMEOUT_MS = 3_000;

/**
 * Whether Supabase can prove a phone number: an SMS provider is on, and codes
 * are required (`phone_autoconfirm` accepts any number unproven). Without it
 * the phone step would strand every new account, so `getAuthSettings` treats
 * the setting as Off and /admin/connections says why.
 *
 * True when Supabase doesn't answer: a hiccup must not drop a required step.
 */
export const canTextCodes = cache(async (): Promise<boolean> => {
  try {
    const res = await fetch(
      `${env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, "")}/auth/v1/settings`,
      {
        headers: { apikey: supabaseAnonKey() },
        next: { revalidate: REVALIDATE_SECONDS },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!res.ok) return true;
    const body = (await res.json()) as {
      external?: { phone?: unknown };
      phone_autoconfirm?: unknown;
    };
    return body.external?.phone === true && body.phone_autoconfirm !== true;
  } catch {
    return true;
  }
});
