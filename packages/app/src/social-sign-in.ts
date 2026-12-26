import type { AppSupabaseClient } from "@acme/api";

/**
 * What the website and the app share about signing in with Apple, Google and
 * Facebook (docs/AUTH.md → Apple, Google and Facebook in the app).
 */

/** How a provider's redirect back to us ended. */
export type OAuthCallback =
  | { kind: "code"; code: string }
  /** The person closed or declined the provider's page: nothing to report. */
  | { kind: "cancelled" }
  /** The account has no email address the provider would share. */
  | { kind: "no-email" }
  | { kind: "signups-closed" }
  | { kind: "failed" };

/**
 * Read the query Supabase sends back after a provider's page. Its wording is
 * only matched, never shown: anyone can write a link to our callback.
 */
export function readOAuthCallback(params: URLSearchParams): OAuthCallback {
  const code = params.get("code");
  if (code) return { kind: "code", code };
  const errorCode = params.get("error_code");
  const description = params.get("error_description") ?? "";
  if (errorCode === "signup_disabled") return { kind: "signups-closed" };
  // Before `access_denied`, which Supabase also uses for its own refusals.
  if (/user email from external provider/i.test(description)) {
    return { kind: "no-email" };
  }
  if (params.get("error") === "access_denied" && !errorCode) {
    return { kind: "cancelled" };
  }
  return { kind: "failed" };
}

/** What to tell someone; null when they cancelled. */
export const OAUTH_FAILURE_TEXT: Record<
  Exclude<OAuthCallback["kind"], "code">,
  string | null
> = {
  cancelled: null,
  "no-email":
    "That account didn’t share an email address, so we can’t use it. Continue with email instead.",
  "signups-closed": "New sign-ups are closed right now.",
  failed: "That didn’t work. Please try again.",
};

/**
 * Finish Sign in with Apple's own sheet: trade Apple's token for a session,
 * then keep the name. Apple gives the name only the first time and never in
 * the token, so losing it here would mean asking the person to type it.
 */
export async function signInWithAppleToken(
  client: AppSupabaseClient,
  credential: {
    identityToken: string;
    /** Unhashed; Apple was given its SHA-256. */
    nonce: string;
    firstName?: string | null;
    lastName?: string | null;
  },
): Promise<void> {
  const { data, error } = await client.auth.signInWithIdToken({
    provider: "apple",
    token: credential.identityToken,
    nonce: credential.nonce,
  });
  if (error) throw error;

  const first = credential.firstName?.trim().slice(0, 80);
  const last = credential.lastName?.trim().slice(0, 80);
  if (!first && !last) return;
  // Signed in either way: without the name, the name step asks for it.
  try {
    await client
      .from("profiles")
      .update({
        ...(first ? { first_name: first } : {}),
        ...(last ? { last_name: last } : {}),
      })
      .eq("id", data.user.id)
      // Never over a name the person already has here.
      .is("first_name", null)
      .is("last_name", null);
  } catch (e) {
    console.warn("[auth] could not save the name from Apple", e);
  }
}
