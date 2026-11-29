import { expect, test } from "@playwright/test";

import { fetchAuthUserByEmail, fetchProfile } from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import {
  fetchEmailText,
  signInWithPasswordUI,
  signUpAndConfirm,
} from "./helpers/mailpit";

/**
 * Admin account editing on /admin/collections/users/:id: changing a member's
 * email / phone writes through to Supabase (payload/hooks/sync-user-to-
 * supabase.ts — service role, email pre-confirmed), and Change Password (a
 * modal) sets their password (/api/cms/user-password). The member then signs
 * in with the new email + password.
 *
 * Acts as the founder (admin) via founder.setup.ts's saved session. Requires
 * SUPABASE_SERVICE_ROLE_KEY in the web app's .env.
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

test("admin edits a member's email, phone and password → member signs in", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const oldEmail = `e2e+member-${stamp}@example.com`;
  const newEmail = `e2e+renamed-${stamp}@example.com`;
  const newPassword = "admin-set-passw0rd";

  // A confirmed member, created in their own browser (mirrored into cms.users
  // on the way through /welcome).
  const memberCtx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  await signUpAndConfirm(await memberCtx.newPage(), {
    name: "Managed Member",
    email: oldEmail,
  });
  await memberCtx.close();
  const authUser = await fetchAuthUserByEmail(oldEmail);
  expect(authUser).toBeDefined();

  // Open the member's CMS row from the Users list.
  await page.goto(
    `/admin/collections/users?search=${encodeURIComponent(oldEmail)}`,
  );
  await page
    .getByRole("link", { name: "Managed Member" })
    .first()
    .click({ timeout: 60_000 });
  await page.waitForURL(/\/admin\/collections\/users\/[^/]+$/);
  await page.waitForLoadState("networkidle");

  // Email + phone (both on the Contact tab), then save → write-through.
  await page.getByRole("button", { name: "Contact" }).click();
  await page.locator("#field-email").fill(newEmail);
  await page.locator("#field-phone").fill("+44 7700 900123");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/successfully/i)).toBeVisible({
    timeout: 30_000,
  });

  const renamed = await fetchAuthUserByEmail(newEmail);
  expect(renamed?.id).toBe(authUser?.id);
  expect(renamed?.email_confirmed_at).toBeTruthy();
  const profile = await fetchProfile(authUser?.id ?? "");
  expect(profile).toMatchObject({ email: newEmail, phone: "+44 7700 900123" });
  // The member is told about the phone change (payload/hooks/notify-contact-
  // change.ts) at their new address.
  expect(
    await fetchEmailText(newEmail, "Your phone number was changed"),
  ).toContain("ending in 0123");

  // Change Password opens a modal (the value is never stored in the CMS).
  await page.getByRole("button", { name: "Change Password" }).click();
  const modal = page.locator(".kit-change-password");
  await modal.getByLabel("New Password").fill(newPassword);
  await modal.getByLabel("Confirm Password").fill(newPassword);
  await modal.getByRole("button", { name: "Change Password" }).click();
  await expect(
    page.getByText("Password changed for Managed Member."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(modal).toBeHidden();
  // …and about the admin-set password (/api/cms/user-password).
  expect(await fetchEmailText(newEmail, "Your password was changed")).toContain(
    "An administrator set a new password",
  );

  // The member signs in with the admin-set email + password.
  const signInCtx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const signInPage = await signInCtx.newPage();
  await signInWithPasswordUI(signInPage, newEmail, newPassword);
  await signInPage.waitForURL(/\/a(\/|$)/, { timeout: 60_000 });
  await signInCtx.close();
});

test("admin sends a reset email instead → member chooses a new password", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const email = `e2e+reset-${stamp}@example.com`;
  const newPassword = "member-chose-passw0rd";

  const memberCtx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  await signUpAndConfirm(await memberCtx.newPage(), {
    name: "Reset Member",
    email,
  });
  await memberCtx.close();

  await page.goto(
    `/admin/collections/users?search=${encodeURIComponent(email)}`,
  );
  await page
    .getByRole("link", { name: "Reset Member" })
    .first()
    .click({ timeout: 60_000 });
  await page.waitForURL(/\/admin\/collections\/users\/[^/]+$/);
  await page.waitForLoadState("networkidle");

  // The admin never sees or sets a password this way.
  await page.getByRole("button", { name: "Change Password" }).click();
  const modal = page.locator(".kit-change-password");
  await modal.getByRole("button", { name: "Send Reset Email Instead" }).click();
  await modal.getByRole("button", { name: "Send Reset Email" }).click();
  await expect(page.getByText("Reset email sent to Reset Member.")).toBeVisible(
    { timeout: 30_000 },
  );

  // A one-time token_hash link, opened in a browser that never saw the site.
  const text = await fetchEmailText(email, "Set a new password");
  const link = /https?:\/\/\S*\/confirm-email\?\S+/.exec(text)?.[0];
  expect(link).toContain("type=recovery");

  const resetCtx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const resetPage = await resetCtx.newPage();
  await resetPage.goto(
    new URL(link ?? "").pathname + new URL(link ?? "").search,
  );
  await resetPage.waitForURL(/\/reset-password/, { timeout: 60_000 });
  await resetPage.locator("#password").fill(newPassword);
  await resetPage.locator("#confirmPassword").fill(newPassword);
  await resetPage.getByRole("button", { name: "Update password" }).click();
  await resetPage.waitForURL(/\/profile/, { timeout: 60_000 });
  await resetCtx.close();

  const signInCtx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const signInPage = await signInCtx.newPage();
  await signInWithPasswordUI(signInPage, email, newPassword);
  await signInPage.waitForURL(/\/a(\/|$)/, { timeout: 60_000 });
  await signInCtx.close();
});

test("an invited member keeps the Display Name the admin typed", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const email = `e2e-named-${stamp}@test.local`;
  const displayName = `Riley Named ${stamp}`;
  const created = await page.request.post("/cms-api/users", {
    data: { email, displayName, roles: ["member"] },
  });
  expect(created.ok()).toBeTruthy();
  const { doc } = (await created.json()) as {
    doc: { id: number | string; supabaseUserId?: string | null };
  };

  // The invite starts the profile with that name…
  const authUser = await fetchAuthUserByEmail(email);
  if (!authUser) throw new Error(`no auth user for ${email}`);
  const profile = await fetchProfile(authUser.id);
  expect(profile?.display_name).toBe(displayName);

  // …so the profile → CMS mirror never replaces it with the email's first
  // part.
  await expect(async () => {
    const res = await page.request.get(`/cms-api/users/${doc.id}?depth=0`);
    const user = (await res.json()) as { displayName?: string | null };
    expect(user.displayName).toBe(displayName);
  }).toPass({ timeout: 20_000 });
});

test("an admin can't trash their own account", async ({ page }) => {
  const me = (await (await page.request.get("/cms-api/users/me")).json()) as {
    user: { id: number | string };
  };
  const res = await page.request.delete(`/cms-api/users/${me.user.id}`);
  expect(res.status()).toBe(403);
});
