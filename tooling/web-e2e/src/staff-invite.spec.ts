import type { Page } from "@playwright/test";

import {
  fetchAuthUserByEmail,
  fetchProfile,
  fetchSiteInvites,
  sendLegacyInvite,
  setSiteInviteExpiry,
} from "./helpers/db";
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
  await inviteePage
    .getByRole("button", { name: `Continue as ${email}` })
    .click();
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

/** The name step, prefilled from the name the admin typed. */
async function confirmName(page: Page, first: string, last: string) {
  await expect(page.getByLabel("First name")).toHaveValue(first, {
    timeout: 60_000,
  });
  await expect(page.getByLabel("Last name")).toHaveValue(last);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Continue" }).click();
}

test("a Member invited from /admin sets a password and lands in the app; resend rotates the link", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const email = `member-invitee-${Date.now()}@test.local`;

  // Create New with the default role (Member): an app user, not staff.
  await page.goto("/admin/collections/users/create");
  await page.locator("#field-inviteEmail").fill(email);
  await page.locator("#field-name").fill("Invited Member");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/successfully/i)).toBeVisible({
    timeout: 30_000,
  });
  const { link: firstLink } = await fetchAuthEmail(email);
  expect(firstLink).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);

  // Resend Invites (the Users list action's route): a new link, and the
  // first one stops working.
  const users = (await (
    await page.request.get(
      `/cms-api/users?where[email][equals]=${encodeURIComponent(email)}&depth=0`,
    )
  ).json()) as { docs: { id: number | string }[] };
  const resent = await page.request.post("/api/cms/users/resend-invites", {
    data: { ids: [users.docs[0]?.id] },
  });
  expect(((await resent.json()) as { sent: number }).sent).toBe(1);
  let link = firstLink;
  await expect(async () => {
    link = (await fetchAuthEmail(email)).link;
    expect(link).not.toBe(firstLink);
  }).toPass({ timeout: 30_000 });
  const statuses = (await fetchSiteInvites(email)).map((i) => i.status);
  expect(statuses).toEqual(["revoked", "pending"]);

  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const invitee = await context.newPage();
  await invitee.goto(firstLink);
  await expect(
    invitee.getByRole("heading", { name: "Ask for a new invite" }),
  ).toBeVisible({ timeout: 30_000 });

  // The new link: Continue → set a password → the member app, not /admin.
  await invitee.goto(link);
  await invitee.getByRole("button", { name: `Continue as ${email}` }).click();
  await invitee.waitForURL(/\/accept-invite/);
  await expect(
    invitee.getByRole("heading", { name: "You’re invited" }),
  ).toBeVisible({ timeout: 15_000 });
  await invitee.waitForLoadState("networkidle");
  await invitee.getByLabel("Password", { exact: true }).fill("password123");
  await invitee.getByLabel("Confirm password").fill("password123");
  await invitee.getByRole("button", { name: "Continue" }).click();
  await confirmName(invitee, "Invited", "Member");
  await invitee.waitForURL(/\/a(?:[/?#]|$)/, { timeout: 30_000 });

  const authUser = await fetchAuthUserByEmail(email);
  expect(authUser?.email_confirmed_at).toBeTruthy();
  expect((await fetchProfile(authUser?.id ?? ""))?.is_staff).toBe(false);
  expect((await fetchSiteInvites(email)).at(-1)?.status).toBe("accepted");

  // Opening it again says it was used.
  await invitee.goto(link);
  await expect(
    invitee.getByRole("heading", { name: "Already used" }),
  ).toBeVisible({ timeout: 30_000 });
  await context.close();
});

test("someone invited before 2.21.2 gets the new link when invited again", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const email = `legacy-invitee-${Date.now()}@test.local`;

  // The old one-hour link, on an account that never accepted it.
  await sendLegacyInvite(email);
  const legacy = await fetchAuthEmail(email);
  expect(legacy.link).toContain("/accept-invite?token_hash=");

  // Inviting them from /admin re-sends to the same pending account: its
  // metadata is refreshed first, so the email has the kit link this time.
  const created = await page.request.post("/cms-api/users", {
    data: { email, displayName: "Legacy Invitee", role: "member" },
  });
  expect(created.ok()).toBeTruthy();
  let link = legacy.link;
  await expect(async () => {
    link = (await fetchAuthEmail(email)).link;
    expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
  }).toPass({ timeout: 90_000 });

  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const invitee = await context.newPage();
  await invitee.goto(link);
  await invitee.getByRole("button", { name: `Continue as ${email}` }).click();
  await invitee.waitForURL(/\/accept-invite/);
  await expect(
    invitee.getByRole("heading", { name: "You’re invited" }),
  ).toBeVisible({ timeout: 15_000 });
  await invitee.waitForLoadState("networkidle");
  await invitee.getByLabel("Password", { exact: true }).fill("password123");
  await invitee.getByLabel("Confirm password").fill("password123");
  await invitee.getByRole("button", { name: "Continue" }).click();
  await confirmName(invitee, "Legacy", "Invitee");
  await invitee.waitForURL(/\/a(?:[/?#]|$)/, { timeout: 30_000 });
  expect((await fetchSiteInvites(email)).at(-1)?.status).toBe("accepted");
  await context.close();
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
