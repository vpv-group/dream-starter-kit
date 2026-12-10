import { fetchSiteInvites, setSiteInviteExpiry } from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { fetchAuthEmail } from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

/**
 * Staff invite e2e: the founder creates a user in the Payload admin (Users →
 * Create New), which emails an invite and gives the invitee their role
 * (payload/hooks/invite-user.ts → lib/invites). The email links to the kit's
 * /invite/{token} page, valid for Invite Expiry Days rather than Supabase's
 * one-hour email OTP; Continue signs the invitee in, /accept-invite sets a
 * password, and they land in /admin.
 *
 * Acts as the founder via the session saved by founder.setup.ts. The invite
 * link is opened in a FRESH browser context on purpose: invites must work in a
 * browser that never saw the site (token_hash verification has no PKCE
 * coupling) — this asserts that property. It also exercises why the template
 * links here directly: a first-ever visit makes Chromium restart the
 * navigation for Payload's site-wide Critical-CH client hint, which burns
 * GoTrue's default link-style one-time token (redirect chain re-run) but is
 * harmless for an explicit verifyOtp call from the page.
 *
 * Requires SUPABASE_SERVICE_ROLE_KEY in the web app's .env (the invite hook
 * uses it; CI provisions it).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

test("inviting a staff user from /admin → accept invite → /admin", async ({
  page,
  browser,
}) => {
  // Payload's admin UI can be slow to first-compile on a cold dev server.
  test.setTimeout(120_000);

  const email = `invitee-${Date.now()}@test.local`;

  await page.goto("/admin/collections/users/create");
  // Target Payload's stable field ids — the users form now carries the full
  // member profile (Display Name / First Name / …), so label text is ambiguous.
  // The invite's email sits above the tabs on the create page (it's on the
  // Contact tab once the user exists).
  await page.locator("#field-inviteEmail").fill(email);
  await page.locator("#field-name").fill("Invited Editor");
  // The role decides staff access (a Member is an app user), so pick Editor
  // in the Role picker (Roles & Permissions, docs/ROLES.md) before saving.
  await page.locator(".kit-role-field .rs__control").click();
  await page
    .getByRole("option", { name: "Editor · Staff", exact: true })
    .click();
  await page.getByRole("button", { name: "Save" }).click();

  // The hook ran iff the doc saved — Payload confirms with a success toast.
  // One retry: local GoTrue under load can 504 mid-invite (the email usually
  // went out anyway); re-saving hits the hook's email_exists → promote path,
  // which is idempotent by design.
  try {
    await expect(page.getByText(/successfully/i)).toBeVisible({
      timeout: 30_000,
    });
  } catch {
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/successfully/i)).toBeVisible({
      timeout: 30_000,
    });
  }

  // The invite email links to the kit's /invite/{token} page: no Supabase
  // token in it, so Supabase's email OTP expiry doesn't apply.
  const { link } = await fetchAuthEmail(email);
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
  expect(link).not.toContain("token_hash");

  // The kit token lasts Invite Expiry Days (7 by default).
  const [invite] = await fetchSiteInvites(email);
  expect(invite?.status).toBe("pending");
  const days =
    (Date.parse(invite?.expires_at ?? "") -
      Date.parse(invite?.created_at ?? "")) /
    86_400_000;
  expect(Math.round(days)).toBe(7);

  // Fresh context = different "browser" than the founder's. The empty
  // storageState matters: browser.newContext() inherits the test's context
  // options, so without it the invitee would silently carry the FOUNDER's
  // cookies from test.use() above.
  const inviteeContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const inviteePage = await inviteeContext.newPage();
  await inviteePage.goto(link);

  // The invite page, then Continue signs them in and asks for a password.
  await inviteePage.getByRole("link", { name: `Continue as ${email}` }).click();
  await inviteePage.waitForURL(/\/accept-invite/);
  await expect(
    inviteePage.getByRole("heading", { name: "You’re invited" }),
  ).toBeVisible({ timeout: 15_000 });
  // Wait for hydration before interacting — a click that fires before React
  // attaches the submit handler silently no-ops (same caveat as critical-path).
  await inviteePage.waitForLoadState("networkidle");

  await inviteePage.getByLabel("Password", { exact: true }).fill("password123");
  await inviteePage.getByLabel("Confirm password").fill("password123");
  await inviteePage.getByRole("button", { name: "Continue" }).click();

  // The Editor role set is_staff at invite time, so /welcome routes staff to /admin (the
  // gate passes) and the SSO bridge maps the session onto the cms.users row above.
  await inviteePage.waitForURL(/\/admin/, { timeout: 30_000 });

  // /welcome marked it accepted: the link now says it was used.
  expect((await fetchSiteInvites(email))[0]?.status).toBe("accepted");
  await inviteeContext.close();
});

test("an expired staff invite link asks for a new invite", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const email = `expired-${Date.now()}@test.local`;

  await page.goto("/admin/collections/users/create");
  await page.locator("#field-inviteEmail").fill(email);
  await page.locator("#field-name").fill("Expired Invitee");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/successfully/i)).toBeVisible({
    timeout: 30_000,
  });
  const { link } = await fetchAuthEmail(email);

  await setSiteInviteExpiry(email, new Date(Date.now() - 60_000));

  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const invitee = await context.newPage();
  await invitee.goto(link);
  await expect(
    invitee.getByRole("heading", { name: "Ask for a new invite" }),
  ).toBeVisible({ timeout: 30_000 });
  await context.close();
});
