import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { MAILPIT_URL } from "./stack";

/**
 * Helpers for the email-confirmation flows. Local Supabase delivers all auth
 * email to Mailpit (bundled with `supabase start`; web UI + REST API on the
 * `[inbucket]` port in supabase/config.toml; MAILPIT_URL overrides it).
 */

interface MailpitSearchResult {
  messages: { ID: string }[];
}
interface MailpitMessage {
  Text: string;
  HTML: string;
}

/** Poll Mailpit for the newest message to `email` (optionally by subject). */
async function fetchLatestMessage(
  email: string,
  timeoutMs: number,
  subject?: string,
): Promise<MailpitMessage> {
  const deadline = Date.now() + timeoutMs;
  const query = subject
    ? `to:"${email}" subject:"${subject}"`
    : `to:"${email}"`;
  for (;;) {
    const search = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(query)}`,
    );
    if (search.ok) {
      // Mailpit returns newest-first.
      const { messages } = (await search.json()) as MailpitSearchResult;
      const id = messages[0]?.ID;
      if (id) {
        const res = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`);
        if (!res.ok) {
          throw new Error(`Mailpit message fetch failed: ${res.status}`);
        }
        return (await res.json()) as MailpitMessage;
      }
    }
    if (Date.now() > deadline) {
      throw new Error(
        `No email for ${email} arrived in Mailpit (${MAILPIT_URL}) within ${timeoutMs}ms. Is \`supabase start\` running with email confirmations on?`,
      );
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

/**
 * Poll Mailpit for the newest message to `email` and return its auth content:
 * the action link (the app's `/confirm-email?token_hash=…` /
 * `/accept-invite?token_hash=…` / `/invite/{token}` links from the kit
 * templates, or a Supabase
 * `/auth/v1/verify` link from default templates) and, when present, the
 * 6-digit OTP code from the customized confirmation template.
 */
export async function fetchAuthEmail(
  email: string,
  {
    timeoutMs = 15_000,
    subject,
  }: {
    timeoutMs?: number;
    /** Only match messages with this subject (e.g. "Confirm your email change"). */
    subject?: string;
  } = {},
): Promise<{ link: string; code: string | null }> {
  return parseAuthEmail(
    await fetchLatestMessage(email, timeoutMs, subject),
    email,
  );
}

/**
 * The plain-text body of the newest email to `email` with `subject` — for
 * notice emails with no link or code (e.g. "Your phone number was changed").
 */
export async function fetchEmailText(
  email: string,
  subject: string,
  timeoutMs = 15_000,
): Promise<string> {
  return (await fetchLatestMessage(email, timeoutMs, subject)).Text;
}

/**
 * The 6-digit code from the newest code-only email to `email` with `subject`
 * (e.g. the "Confirm it's you" reauthentication email, which has no link).
 */
export async function fetchEmailCode(
  email: string,
  subject: string,
  timeoutMs = 15_000,
): Promise<string> {
  const message = await fetchLatestMessage(email, timeoutMs, subject);
  const code = /\b\d{6}\b/.exec(message.Text)?.[0];
  if (!code) throw new Error(`Email "${subject}" to ${email} has no code.`);
  return code;
}

function parseAuthEmail(
  message: MailpitMessage,
  email: string,
): { link: string; code: string | null } {
  const actionUrl =
    /https?:\/\/[^\s"'<>]*(?:\/auth\/v1\/verify|\/(?:accept-invite|confirm-email)\?token_hash=|\/invite\/[A-Za-z0-9_-]{16,256})[^\s"'<>]*/;
  // Prefer the plain-text body; fall back to HTML (with entities unescaped).
  const link =
    actionUrl.exec(message.Text)?.[0] ??
    actionUrl.exec(message.HTML.replaceAll("&amp;", "&"))?.[0];
  if (!link) {
    throw new Error(`Email to ${email} contains no auth action link.`);
  }
  const code = /\b\d{6}\b/.exec(message.Text)?.[0] ?? null;
  return { link, code };
}

const DEFAULT_PASSWORD = "password123";

/**
 * Sign up through the UI, ending on the /check-email screen. Email
 * confirmations are ON locally (matching hosted Supabase), so submitting the
 * form routes there instead of into the app.
 *
 * Resilience: under local load (next dev compile storms starving Docker),
 * GoTrue can blow its 10s gateway deadline and answer 504 — even though the
 * user WAS created and the confirmation email sent. The form then stays on
 * /sign-up showing an error toast. Rather than fail on infra slowness, fall
 * through to /check-email ourselves; the Mailpit fetch that follows still
 * fails loudly if no email ever arrived (a real signup failure).
 */
export async function signUpToCheckEmail(
  page: Page,
  {
    name,
    email,
    password = DEFAULT_PASSWORD,
  }: { name: string; email: string; password?: string },
): Promise<void> {
  // login-05 multi-step sign-up: chooser → email step → name + password step.
  // (Password is enabled in the default config, so "Continue with email" routes
  // to the name/password step where the founder's display_name is captured.)
  await page.goto("/sign-up");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.locator('input[type="email"]').fill(email);
  await page.getByRole("button", { name: "Continue with email" }).click();
  // "Ana Lopez" → First name + Last name; a single word leaves Last name blank.
  const [first = "", ...rest] = name.split(" ");
  await page.getByLabel("First name").fill(first);
  await page.getByLabel("Last name").fill(rest.join(" "));
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await page.waitForURL(/\/check-email/, { timeout: 20_000 }).catch(() =>
    // Signup response lost (e.g. GoTrue 504) — the account usually exists
    // anyway; continue on /check-email and let the email fetch decide.
    page.goto(`/check-email?email=${encodeURIComponent(email)}`),
  );
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
}

/**
 * Sign IN with email + password through the login-05 flow. The default config
 * makes magic link the primary email method, so password is reached via "Use
 * password instead" on the email step (no magic-link email sent). Leaves the
 * caller on whatever the sign-in resolves to (the app, or /check-email if the
 * email is unconfirmed).
 */
export async function signInWithPasswordUI(
  page: Page,
  email: string,
  password: string = DEFAULT_PASSWORD,
): Promise<void> {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.locator('input[type="email"]').fill(email);
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/**
 * Sign up through the UI and complete email confirmation by following the
 * emailed link from Mailpit (/confirm-email?token_hash=… — verified by the
 * page via verifyOtp, no PKCE coupling). It ends on /welcome, which routes
 * the founder to /cms-setup and everyone else to /a — assert the
 * destination in the caller.
 */
export async function signUpAndConfirm(
  page: Page,
  opts: { name: string; email: string; password?: string },
): Promise<void> {
  await signUpToCheckEmail(page, opts);
  const { link } = await fetchAuthEmail(opts.email);
  await page.goto(link);
  // /confirm-email verifies the token client-side, then hard-navigates through
  // /welcome to the destination — wait out both hops (slow on a loaded dev
  // server) so callers can assert the final URL directly.
  await page.waitForURL(
    (url) =>
      !url.pathname.startsWith("/confirm-email") &&
      !url.pathname.startsWith("/welcome"),
    { timeout: 60_000 },
  );
}
