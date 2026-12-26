import type { Provider, Session, User } from "@supabase/supabase-js";

import type { AppSupabaseClient } from "@acme/api";
import { runBeforeSignOutHooks } from "@acme/api";

import type { SignInInput, SignUpInput } from "./validators/auth";
import { namesMetadata } from "./signup-steps";

/**
 * Cross-platform auth actions over the injected Supabase client (web + native).
 * Each throws on error so callers can use try/catch or react-query.
 */

export async function signInWithPassword(
  client: AppSupabaseClient,
  { email, password }: SignInInput,
  opts?: { captchaToken?: string },
): Promise<void> {
  const { error } = await client.auth.signInWithPassword({
    email,
    password,
    options: opts?.captchaToken
      ? { captchaToken: opts.captchaToken }
      : undefined,
  });
  if (error) throw error;
}

/**
 * Returns the signUp result so callers can branch on `session`: non-null means
 * the user is signed in (email confirmations off); null means a confirmation
 * email was sent — including Supabase's obfuscated already-registered response,
 * which deliberately looks the same so account existence isn't leaked.
 */
export async function signUpWithPassword(
  client: AppSupabaseClient,
  { email, password, displayName, firstName, lastName }: SignUpInput,
  opts?: { emailRedirectTo?: string; captchaToken?: string },
): Promise<{ user: User | null; session: Session | null }> {
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data:
        displayName || firstName || lastName
          ? {
              ...namesMetadata({ firstName, lastName }),
              ...(displayName ? { display_name: displayName } : {}),
            }
          : undefined,
      emailRedirectTo: opts?.emailRedirectTo,
      captchaToken: opts?.captchaToken,
    },
  });
  if (error) throw error;
  return data;
}

/**
 * Verify the 6-digit sign-up confirmation code from the email (the manual
 * alternative to clicking the confirmation link). Unlike the link, this is not
 * PKCE-coupled, so it works from any browser/device. Establishes a session.
 */
export async function verifySignUpCode(
  client: AppSupabaseClient,
  email: string,
  token: string,
): Promise<void> {
  const { error } = await client.auth.verifyOtp({
    email,
    token,
    type: "signup",
  });
  if (error) throw error;
}

/**
 * Verify a 6-digit email **login** code (the OTP sign-in method, distinct from
 * the sign-up confirmation code in `verifySignUpCode`). Pairs with
 * `signInWithOtp` to complete a passwordless code sign-in; establishes a session.
 */
export async function verifyEmailLoginCode(
  client: AppSupabaseClient,
  email: string,
  token: string,
): Promise<void> {
  const { error } = await client.auth.verifyOtp({
    email,
    token,
    type: "email",
  });
  if (error) throw error;
}

/**
 * The `type` values an emailed `/confirm-email?token_hash=…&type=…` link
 * carries (the kit's templates in supabase/templates/): sign-up confirmation,
 * magic-link sign-in, the secure email change, and password reset. The web page
 * and the native app (when the link opens it, docs/AUTH.md → Email links open the app) both
 * verify them the same way.
 */
export type EmailLinkType =
  "signup" | "magiclink" | "email" | "email_change" | "recovery";

const EMAIL_LINK_TYPES = new Set<string>([
  "signup",
  "magiclink",
  "email",
  "email_change",
  "recovery",
]);

/** The link's `type`, defaulting to "signup" like the web page; null if unknown. */
export function emailLinkType(
  value: string | null | undefined,
): EmailLinkType | null {
  const type = value ?? "signup";
  return EMAIL_LINK_TYPES.has(type) ? (type as EmailLinkType) : null;
}

/**
 * Verify an emailed link's one-time token. Needs no CAPTCHA and no PKCE
 * verifier, so it works in whichever browser or app the link opens.
 * `signedIn` is false only for the first of the two secure email-change
 * confirmations, which is accepted but waits for the other address.
 */
export async function verifyEmailLink(
  client: AppSupabaseClient,
  tokenHash: string,
  type: EmailLinkType,
): Promise<{ signedIn: boolean }> {
  const { data, error } = await client.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });
  if (error) throw error;
  return { signedIn: Boolean(data.session) };
}

/**
 * Re-send the sign-up confirmation email (link + code). GoTrue checks the
 * CAPTCHA on this call too, so pass a token when it's on.
 */
export async function resendSignUpEmail(
  client: AppSupabaseClient,
  email: string,
  opts?: { emailRedirectTo?: string; captchaToken?: string },
): Promise<void> {
  const { error } = await client.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: opts?.emailRedirectTo,
      captchaToken: opts?.captchaToken,
    },
  });
  if (error) throw error;
}

/**
 * Magic-link / email OTP sign-in.
 *
 * `shouldCreateUser` MUST be passed explicitly by callers: GoTrue defaults it to
 * `true`, so a bare call turns the sign-IN page into a silent sign-up path that
 * bypasses the `allowSignups` (invite-only) toggle, the email-domain rules, and
 * terms acceptance. Sign-in should pass `false` (GoTrue then rejects unknown
 * emails with "Signups not allowed for otp"); the passwordless sign-UP path
 * passes `true` (already gated by those rules before this call).
 */
export async function signInWithOtp(
  client: AppSupabaseClient,
  email: string,
  opts?: {
    emailRedirectTo?: string;
    captchaToken?: string;
    shouldCreateUser?: boolean;
    /** Names from the sign-up form. Only a new account keeps them. */
    names?: { firstName?: string; lastName?: string };
  },
): Promise<void> {
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: opts?.emailRedirectTo,
      captchaToken: opts?.captchaToken,
      shouldCreateUser: opts?.shouldCreateUser,
      data: opts?.names ? namesMetadata(opts.names) : undefined,
    },
  });
  if (error) throw error;
}

/**
 * Text a 6-digit code to a number the signed-in person wants on their account.
 * `verified` is true when there is nothing to prove: it's already theirs.
 */
export async function sendPhoneCode(
  client: AppSupabaseClient,
  phone: string,
): Promise<{ verified: boolean }> {
  const { data, error } = await client.auth.updateUser({ phone });
  if (error) throw error;
  // Supabase keeps numbers without the "+".
  return {
    verified: Boolean(
      data.user.phone_confirmed_at &&
      data.user.phone === phone.replace(/\D/g, ""),
    ),
  };
}

/** Prove the number `sendPhoneCode` texted; it then belongs to the account. */
export async function verifyPhoneCode(
  client: AppSupabaseClient,
  phone: string,
  token: string,
): Promise<void> {
  const { error } = await client.auth.verifyOtp({
    phone,
    token,
    type: "phone_change",
  });
  if (error) throw error;
}

/**
 * Text a log-in code to a verified number. Never creates an account: people
 * sign up with an email first, which invites, billing and /admin rely on.
 */
export async function signInWithPhone(
  client: AppSupabaseClient,
  phone: string,
  opts?: { captchaToken?: string },
): Promise<void> {
  const { error } = await client.auth.signInWithOtp({
    phone,
    options: { shouldCreateUser: false, captchaToken: opts?.captchaToken },
  });
  if (error) throw error;
}

/** Log in with the code from `signInWithPhone`. */
export async function verifyPhoneLoginCode(
  client: AppSupabaseClient,
  phone: string,
  token: string,
): Promise<void> {
  const { error } = await client.auth.verifyOtp({ phone, token, type: "sms" });
  if (error) throw error;
}

/**
 * What to tell someone when a phone step fails, keyed on GoTrue's error codes;
 * null for errors that aren't about phones.
 */
export function phoneErrorMessage(error: unknown): string | null {
  switch ((error as { code?: unknown } | null)?.code) {
    case "phone_exists":
      return "That number is already on another account.";
    // Log in only: Supabase won't create an account for an unknown number.
    case "otp_disabled":
      return "We couldn’t find an account with that number. Log in with your email instead.";
    case "sms_send_failed":
    case "phone_provider_disabled":
      return "We couldn’t send a text to that number. Check it and try again.";
    case "otp_expired":
      return "That code is wrong or has expired. Check it, or send a new one.";
    case "over_sms_send_rate_limit":
      return "Too many texts right now. Wait a minute and try again.";
    default:
      return null;
  }
}

/**
 * OAuth sign-in. On web, pass a redirectTo to the /auth/callback route. On
 * native, pass skipBrowserRedirect:true and open the returned `url` with
 * expo-web-browser, then exchange the code from the deep link.
 */
export function signInWithOAuth(
  client: AppSupabaseClient,
  provider: Provider,
  opts?: { redirectTo?: string; skipBrowserRedirect?: boolean },
) {
  return client.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: opts?.redirectTo,
      skipBrowserRedirect: opts?.skipBrowserRedirect,
    },
  });
}

/**
 * SAML 2.0 SSO sign-in. Pass `providerId` (a registered Supabase SSO provider)
 * or an email `domain` to let Supabase resolve the provider. Returns
 * `{ data: { url }, error }`; on web redirect to `data.url`, on native open it
 * with expo-web-browser and exchange the code from the deep link (like OAuth).
 *
 * Requires SAML enabled in Supabase ([auth.sso]) with an IdP registered via
 * `supabase sso add` — this is gated in the UI by the auth-settings global but
 * the actual capability lives in GoTrue (see docs/AUTH.md).
 */
export function signInWithSSO(
  client: AppSupabaseClient,
  params: { domain?: string; providerId?: string },
  opts?: {
    redirectTo?: string;
    skipBrowserRedirect?: boolean;
    captchaToken?: string;
  },
) {
  const options = {
    redirectTo: opts?.redirectTo,
    skipBrowserRedirect: opts?.skipBrowserRedirect,
    captchaToken: opts?.captchaToken,
  };
  return client.auth.signInWithSSO(
    params.providerId
      ? { providerId: params.providerId, options }
      : { domain: params.domain ?? "", options },
  );
}

export async function resetPasswordForEmail(
  client: AppSupabaseClient,
  email: string,
  redirectTo: string,
  opts?: { captchaToken?: string },
): Promise<void> {
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo,
    captchaToken: opts?.captchaToken,
  });
  if (error) throw error;
}

export async function updatePassword(
  client: AppSupabaseClient,
  password: string,
): Promise<void> {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Account settings (/profile on web + native) — docs/AUTH.md → Account settings
// ---------------------------------------------------------------------------

/**
 * Ask Supabase to change the signed-in user's email. Nothing changes yet: with
 * "Secure email change" ON (the hosted default; `double_confirm_changes` locally)
 * Supabase emails a confirmation link to BOTH the current and the new address,
 * and `auth.users.email` flips only once both are confirmed (until then the new
 * address sits in `user.new_email`). The kit's email_change template links to
 * /confirm-email, which verifies each link; `emailRedirectTo` is where it
 * returns the user afterwards.
 */
export async function requestEmailChange(
  client: AppSupabaseClient,
  email: string,
  opts?: { emailRedirectTo?: string },
): Promise<void> {
  const { error } = await client.auth.updateUser(
    { email },
    opts?.emailRedirectTo
      ? { emailRedirectTo: opts.emailRedirectTo }
      : undefined,
  );
  if (error) throw error;
}

/** Re-send the pending email-change confirmation(s) for `newEmail`. */
export async function resendEmailChange(
  client: AppSupabaseClient,
  newEmail: string,
  opts?: { emailRedirectTo?: string },
): Promise<void> {
  const { error } = await client.auth.resend({
    type: "email_change",
    email: newEmail,
    options: opts?.emailRedirectTo
      ? { emailRedirectTo: opts.emailRedirectTo }
      : undefined,
  });
  if (error) throw error;
}

/**
 * Change the signed-in user's password. With "Secure password change" ON, a
 * session older than 24h is rejected with `reauthentication_needed` — call
 * {@link sendReauthenticationCode}, then retry with the emailed code as `nonce`.
 */
export async function changePassword(
  client: AppSupabaseClient,
  password: string,
  nonce?: string,
): Promise<void> {
  const { error } = await client.auth.updateUser(
    nonce ? { password, nonce } : { password },
  );
  if (error) throw error;
}

/** Email the signed-in user a one-time reauthentication code (the nonce). */
export async function sendReauthenticationCode(
  client: AppSupabaseClient,
): Promise<void> {
  const { error } = await client.auth.reauthenticate();
  if (error) throw error;
}

/** True for GoTrue's "this change needs a reauthentication nonce" error. */
export function isReauthenticationNeeded(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "reauthentication_needed"
  );
}

/** True for GoTrue's "that reauthentication code is wrong or expired" error. */
export function isReauthenticationInvalid(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "reauthentication_not_valid"
  );
}

/**
 * Human message for an account-settings auth error, keyed on GoTrue's stable
 * error codes (falls back to the error's own message).
 */
export function accountErrorMessage(error: unknown, fallback: string): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;
  switch (code) {
    case "email_exists":
      return "That email address is already in use.";
    case "same_password":
      return "Choose a password different from your current one.";
    case "weak_password":
      return "That password is too weak. Try a longer one.";
    case "reauthentication_not_valid":
      return "That code is invalid or expired. Request a new one.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many requests. Wait a moment and try again.";
    case "email_address_invalid":
      return "Enter a valid email address.";
    default:
      return error instanceof Error && error.message ? error.message : fallback;
  }
}

export async function signOut(client: AppSupabaseClient): Promise<void> {
  // Session-scoped cleanup registered by modules (e.g. unregistering this
  // device's push token) — best effort and time-boxed, never blocks sign-out.
  await runBeforeSignOutHooks(client).catch(() => undefined);
  const { error } = await client.auth.signOut();
  if (!error) return;
  // A failed GLOBAL revoke (network blip / 5xx) leaves the LOCAL session fully
  // intact in auth-js — it returns the error *before* clearing local storage for
  // anything other than an already-invalid session. That's a shared-machine
  // hazard, because callers navigate to /sign-in believing logout succeeded.
  // Force a LOCAL sign-out (no server call) so the session cookies/storage are
  // actually cleared, then surface the original error to the caller.
  await client.auth.signOut({ scope: "local" }).catch(() => undefined);
  throw error;
}

/**
 * Ensure the visitor has *some* Supabase session, minting an **anonymous** one
 * if they're logged out. Called before the first per-user write (e.g. favoriting
 * any content) so the action ties to a real `auth.uid()` — later converted to a
 * permanent account once an email is known at checkout. Idempotent: returns the
 * existing user when already signed in (anonymous or not).
 *
 * `captchaToken` is required when Supabase has CAPTCHA enabled (anonymous
 * sign-ins are the prime bot target — see docs/TURNSTILE.md).
 */
export async function ensureAnonSession(
  client: AppSupabaseClient,
  opts?: { captchaToken?: string },
): Promise<User> {
  const { data: sessionData } = await client.auth.getSession();
  const existing = sessionData.session?.user;
  if (existing) return existing;

  const { data, error } = await client.auth.signInAnonymously({
    options: opts?.captchaToken
      ? { captchaToken: opts.captchaToken }
      : undefined,
  });
  if (error) throw error;
  if (!data.user) throw new Error("Anonymous sign-in returned no user.");
  return data.user;
}

/** True when the signed-in user is a Supabase anonymous user. */
export function isAnonymousUser(user: User | null | undefined): boolean {
  return Boolean(user?.is_anonymous);
}

/**
 * Convert the current anonymous user to a permanent one by attaching an email.
 * Supabase sends a confirmation email (with `enable_confirmations`); the user
 * becomes permanent on click. Optionally stamp profile data (name/phone/address)
 * into user_metadata at the same time. Throws on conflict (`email_exists`) so the
 * caller can run the merge path. No-op-safe to call only when `is_anonymous`.
 */
export async function convertAnonToPermanent(
  client: AppSupabaseClient,
  email: string,
  opts?: { emailRedirectTo?: string; data?: Record<string, unknown> },
): Promise<void> {
  const { error } = await client.auth.updateUser(
    { email, data: opts?.data },
    opts?.emailRedirectTo
      ? { emailRedirectTo: opts.emailRedirectTo }
      : undefined,
  );
  if (error) throw error;
}
