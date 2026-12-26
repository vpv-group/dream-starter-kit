import { createConfirmedUser, deleteAuthUser } from "./helpers/db";
import { fetchAuthEmail, signInWithPasswordUI } from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

// One worker: each test sends auth email, and local GoTrue answers 504 when
// several land at once (see auth.spec.ts).
test.describe.configure({ mode: "default" });

/**
 * Sign-in paths beyond sign-up (auth.spec.ts): the emailed sign-in link and
 * the password reset, both through the kit's own /confirm-email?token_hash=…
 * links (supabase/templates), and where each sends the person afterwards.
 */
function uniqueEmail() {
  return `e2e+${Date.now()}-${crypto.randomUUID().slice(0, 6)}@example.com`;
}

test("the emailed sign-in link returns to the page that asked for sign-in", async ({
  page,
}) => {
  const email = uniqueEmail();
  const id = await createConfirmedUser(email, "password123", "Link User");
  try {
    // Signed out, a protected page keeps its query string through sign-in.
    await page.goto("/billing?from=e2e");
    await page.waitForURL(/\/sign-in\?/);
    expect(new URL(page.url()).searchParams.get("redirectTo")).toBe(
      "/billing?from=e2e",
    );

    await page.getByRole("button", { name: "Continue with email" }).click();
    await page.locator('input[type="email"]').fill(email);
    await page.getByRole("button", { name: "Continue with email" }).click();
    const { link } = await fetchAuthEmail(email, {
      subject: "Your sign-in link",
    });
    await page.goto(link);
    await page.waitForURL(/\/billing\?from=e2e/, { timeout: 60_000 });
  } finally {
    await deleteAuthUser(id);
  }
});

test("forgot password: the emailed link sets a new password, once", async ({
  page,
  browser,
}) => {
  const email = uniqueEmail();
  const id = await createConfirmedUser(email, "password123", "Reset User");
  try {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    const { link } = await fetchAuthEmail(email, {
      subject: "Reset your password",
    });
    expect(link).toContain("/confirm-email?token_hash=");

    await page.goto(link);
    await page.waitForURL(/\/reset-password/, { timeout: 60_000 });
    // Authentication → Min Password Length applies here too.
    await page.getByLabel("New password").fill("short");
    await page.getByLabel("Confirm password").fill("short");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByText(/Use at least \d+ characters/)).toBeVisible();

    await page.getByLabel("New password").fill("a-new-password-1");
    await page.getByLabel("Confirm password").fill("a-new-password-1");
    await page.getByRole("button", { name: "Update password" }).click();
    await page.waitForURL(/\/profile/, { timeout: 60_000 });

    // The used link is dead, also in a browser signed in as someone else: it
    // must not lead to a reset form for that session's account.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    const otherEmail = uniqueEmail();
    const otherId = await createConfirmedUser(
      otherEmail,
      "password123",
      "Other User",
    );
    try {
      await signInWithPasswordUI(otherPage, otherEmail);
      await otherPage.waitForURL(/\/a(?:[/?#]|$)/, { timeout: 60_000 });
      await otherPage.goto(link);
      await expect(
        otherPage.getByRole("heading", { name: "Link invalid or expired" }),
      ).toBeVisible({ timeout: 30_000 });
    } finally {
      await other.close();
      await deleteAuthUser(otherId);
    }

    // The new password signs in.
    const fresh = await browser.newContext();
    const freshPage = await fresh.newPage();
    await signInWithPasswordUI(freshPage, email, "a-new-password-1");
    await freshPage.waitForURL(/\/a(?:[/?#]|$)/, { timeout: 60_000 });
    await fresh.close();
  } finally {
    await deleteAuthUser(id);
  }
});

test("a failed sign-in link says so on the sign-in page", async ({ page }) => {
  await page.goto("/sign-in?error=auth_callback");
  await expect(page.getByText(/sign-in link didn’t work/)).toBeVisible();
});

test("coming back from a provider without signing in", async ({ page }) => {
  // What Supabase appends, twice, when the account has no email to share.
  const noEmail =
    "error=server_error&error_code=unexpected_failure&error_description=Error+getting+user+email+from+external+provider";
  await page.goto(`/auth/callback?${noEmail}#${noEmail}`);
  await expect(page.getByText(/didn’t share an email address/)).toBeVisible();
  await expect(page.getByText(/That link didn’t work/)).toHaveCount(0);
  // Pressing Cancel on the provider's page isn't an error.
  await page.goto("/auth/callback?error=access_denied#error=access_denied");
  await expect(page).toHaveURL(/\/sign-in#?$/);
  await expect(page.getByText(/didn’t work/)).toHaveCount(0);
});
