import {
  fetchAuthEmail,
  signInWithPasswordUI,
  signUpAndConfirm,
  signUpToCheckEmail,
} from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

// Run this file's tests sequentially (one worker): every test starts with a
// sign-up, and firing all three simultaneously can push local GoTrue past its
// 10s request deadline (each signup sends a confirmation email) → 504s. Other
// spec files still run in parallel; "default" (unlike "serial") doesn't skip
// the remaining tests when one fails.
test.describe.configure({ mode: "default" });

/**
 * Auth e2e against local Supabase. The kit ships an EMPTY seed (no seeded
 * accounts) so tests sign UP fresh accounts rather than signing in to seed
 * data (the founder already exists — see founder.setup.ts — so these are
 * non-staff users). Email confirmations are ON (`supabase/config.toml`,
 * matching hosted Supabase): sign-up lands on /check-email and is completed
 * either by the emailed link or the emailed 6-digit code, both pulled from
 * Mailpit. Each test uses a unique email so repeated runs against the same DB
 * don't collide.
 */
function uniqueEmail() {
  return `e2e+${Date.now()}-${crypto.randomUUID().slice(0, 6)}@example.com`;
}

test("signing up + confirming via the email link lands on the dashboard", async ({
  page,
}) => {
  await signUpAndConfirm(page, { name: "E2E User", email: uniqueEmail() });
  await expect(page).toHaveURL(/\/a(?:[/?#]|$)/);
});

test("signing up + entering the email code manually lands on the dashboard", async ({
  page,
}) => {
  const email = uniqueEmail();
  await signUpToCheckEmail(page, { name: "E2E User", email });

  // The manual path: the same email carries a 6-digit code, verified inline.
  await page.getByRole("button", { name: "Enter code manually" }).click();
  const { code } = await fetchAuthEmail(email);
  expect(code).toBeTruthy();
  await page.getByLabel("Login code").fill(code ?? "");
  await page.getByRole("button", { name: "Continue with login code" }).click();

  // verifyOtp + hard nav through /welcome; allow for cold compiles under load.
  await page.waitForURL(/\/a(?:[/?#]|$)/, { timeout: 30_000 });
});

test("signing in before confirming re-sends the confirmation email", async ({
  page,
}) => {
  // Recovery path: the original confirmation link expired/broke (e.g. the
  // hosted project's redirect URLs weren't configured yet). Signing in with
  // the right password but an unconfirmed email must re-send a FRESH
  // confirmation and land back on /check-email — not dead-end on a toast.
  const email = uniqueEmail();
  await signUpToCheckEmail(page, { name: "E2E User", email });
  const first = await fetchAuthEmail(email);

  // GoTrue refuses another confirmation email within `max_frequency` of the
  // last one (supabase/config.toml [auth.email], 1s locally; 60s hosted) with
  // 429 over_email_send_rate_limit — the UI then still lands on /check-email,
  // whose own Resend button covers it. Against a production build the sign-in
  // can arrive inside that window (`next dev` compiles were always slower), so
  // wait it out to test the resend itself.
  await page.waitForTimeout(1_500);

  await signInWithPasswordUI(page, email);
  await page.waitForURL(/\/check-email/);

  // A fresh confirmation arrived (new one-time token → different link).
  let link = first.link;
  await expect(async () => {
    const latest = await fetchAuthEmail(email);
    expect(latest.link).not.toBe(first.link);
    link = latest.link;
  }).toPass({ timeout: 20_000 });

  // The new link completes the flow.
  await page.goto(link);
  await page.waitForURL(/\/a(?:[/?#]|$)/, { timeout: 30_000 });
});

test("a signed-in user is bounced away from auth pages", async ({ page }) => {
  await signUpAndConfirm(page, { name: "E2E User", email: uniqueEmail() });
  await expect(page).toHaveURL(/\/a(?:[/?#]|$)/);
  await page.goto("/sign-in");
  await expect(page).toHaveURL(/\/a(?:[/?#]|$)/);
});

test("/sign-up?email= prefills the email step as an editable value", async ({
  page,
}) => {
  await page.goto("/sign-up?email=someone%40example.com");
  await page.getByRole("button", { name: "Continue with email" }).click();
  const input = page.getByRole("textbox", { name: "Email" });
  await expect(input).toHaveValue("someone@example.com");
  await expect(input).toBeEditable();
  await input.fill("other@example.com");
  await expect(input).toHaveValue("other@example.com");
});
