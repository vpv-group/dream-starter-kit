import type { Page } from "@playwright/test";

import { setPhoneSignup } from "./helpers/account-model";
import {
  createConfirmedUser,
  deleteAuthUser,
  fetchAuthUserByEmail,
  fetchProfile,
  releasePhone,
} from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { fetchAuthEmail } from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

/**
 * The phone step of sign-up and logging in by phone (docs/AUTH.md → Phone
 * numbers). Nothing is texted: these numbers always get the code 123456
 * (supabase/config.toml → [auth.sms.test_otp]).
 */
const CODE = "123456";
const phoneHeading = (page: Page) =>
  page.getByRole("heading", { name: "What’s your phone number?" });
const nameHeading = (page: Page) =>
  page.getByRole("heading", { name: "What’s your name?" });

/** Settings reach other requests through a short cache. */
const LONG = { timeout: 60_000 };

test.describe.configure({ mode: "serial" });
test.afterAll(() => setPhoneSignup("off"));

/** Sign up by emailed link, landing on the first step after it. */
async function signUp(page: Page): Promise<string> {
  const email = `e2e+phone-${Date.now()}-${crypto.randomUUID().slice(0, 5)}@example.com`;
  await page.goto("/sign-up");
  // Sign-up starts with an email; only logging in offers a phone.
  await expect(
    page.getByRole("button", { name: "Continue with phone" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.locator('input[type="email"]').fill(email);
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: /^Email me a/ }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible({ timeout: 30_000 });
  await page.goto((await fetchAuthEmail(email)).link);
  await expect(phoneHeading(page)).toBeVisible(LONG);
  return email;
}

/** `digits` after the field's own "+1". */
async function sendCode(page: Page, digits: string): Promise<void> {
  // Hydration before typing (a keypress before React attaches is lost).
  await page.waitForLoadState("networkidle");
  const field = page.getByLabel("Phone number");
  await expect(field).toHaveValue("+1 ");
  await field.pressSequentially(digits);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Verify your phone number" }),
  ).toBeVisible({ timeout: 30_000 });
}

async function giveName(page: Page, first: string, last: string) {
  await page.waitForLoadState("networkidle");
  await page.getByLabel("First name").fill(first);
  await page.getByLabel("Last name").fill(last);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/a(\/|\?|$)/, LONG);
}

test("a required phone is verified at sign-up, shows in admin, and logs in", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const phone = "+15555550100";
  await releasePhone(phone);
  await setPhoneSignup("required");

  const email = await signUp(page);
  await expect(page.getByRole("button", { name: "Not now" })).toHaveCount(0);
  // Leaving halfway resumes here.
  await page.goto("/a");
  await expect(phoneHeading(page)).toBeVisible(LONG);

  await page.waitForLoadState("networkidle");
  await page.getByLabel("Phone number").pressSequentially("555");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("Enter your full phone number")).toBeVisible();
  await page.goto("/welcome/phone");

  await sendCode(page, "5555550100");
  await expect(page.getByText("+1 555 555 0100")).toBeVisible();
  await page.getByLabel("6-digit code").pressSequentially("000000");
  await expect(page.getByText("That code is wrong or has expired")).toBeVisible(
    { timeout: 30_000 },
  );
  await page.getByLabel("6-digit code").pressSequentially(CODE);

  await expect(nameHeading(page)).toBeVisible(LONG);
  await giveName(page, "Grace", "Hopper");

  const id = (await fetchAuthUserByEmail(email))?.id ?? "";
  const saved = await fetchProfile(id);
  expect(saved?.phone).toBe(phone);
  expect(saved?.phone_verified_at).toBeTruthy();

  await page.goto("/profile");
  await expect(page.getByText(/^Verified\. You can log in/)).toBeVisible(LONG);

  // Log in with the number alone, in a fresh browser.
  const visitor = await browser.newContext();
  const admin = await browser.newContext({
    storageState: FOUNDER_STORAGE_STATE,
  });
  try {
    const login = await visitor.newPage();
    await login.goto("/sign-in");
    await login.getByRole("button", { name: "Continue with phone" }).click();
    await sendCode(login, "5555550100");
    await login.getByLabel("6-digit code").pressSequentially(CODE);
    await login.waitForURL(/\/a(\/|\?|$)/, LONG);

    // /admin shows it verified, and a changed number clears that.
    const readUser = async () => {
      const res = await admin.request.get(
        `/cms-api/users?depth=0&where[supabaseUserId][equals]=${id}`,
      );
      const { docs } = (await res.json()) as {
        docs: Record<string, unknown>[];
      };
      return docs[0];
    };
    await expect(async () => {
      const user = await readUser();
      expect(user).toMatchObject({ phone });
      expect(user?.phoneVerifiedAt).toBeTruthy();
    }).toPass({ timeout: 30_000 });
    const edited = await admin.request.patch(
      `/cms-api/users/${String((await readUser())?.id)}`,
      { data: { phone: "+1 555 555 0199" } },
    );
    expect(edited.ok()).toBeTruthy();
    expect((await readUser())?.phoneVerifiedAt).toBeNull();
    expect((await fetchProfile(id))?.phone_verified_at).toBeNull();
  } finally {
    await visitor.close();
    await admin.close();
  }
  await deleteAuthUser(id);
});

test("an optional phone can be put off, and verified later from the profile", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const phone = "+15555550101";
  await releasePhone(phone);
  await setPhoneSignup("optional");

  const email = await signUp(page);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(nameHeading(page)).toBeVisible(LONG);
  await giveName(page, "Ada", "Lovelace");

  const id = (await fetchAuthUserByEmail(email))?.id ?? "";
  expect(await fetchProfile(id)).toMatchObject({
    phone: null,
    phone_verified_at: null,
  });

  await page.goto("/profile");
  await page.getByRole("link", { name: "Add and verify a number" }).click();
  await sendCode(page, "5555550101");
  await page.getByLabel("6-digit code").pressSequentially(CODE);
  await page.waitForURL(/\/profile/, LONG);
  await expect(page.getByText(/^Verified\. You can log in/)).toBeVisible(LONG);
  expect((await fetchProfile(id))?.phone).toBe(phone);
  await deleteAuthUser(id);
});

test("a number with no account can't log in, or make one", async ({ page }) => {
  await setPhoneSignup("optional");
  await releasePhone("+15555550102");
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue with phone" }).click();
  await page.getByLabel("Phone number").pressSequentially("5555550102");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByText("We couldn’t find an account with that number"),
  ).toBeVisible({ timeout: 30_000 });
});

test("accounts that already finished sign-up are left alone", async ({
  page,
}) => {
  const email = `e2e+phone-old-${Date.now()}@example.com`;
  const id = await createConfirmedUser(email, "Passw0rd!phone", "Old Timer");
  const signIn = async () => {
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Continue with email" }).click();
    await page.locator('input[type="email"]').fill(email);
    await page.getByRole("button", { name: "Use password instead" }).click();
    await page.getByLabel("Password").fill("Passw0rd!phone");
    await page.getByRole("button", { name: "Log in" }).click();
  };
  try {
    await setPhoneSignup("off");
    await signIn();
    await page.waitForURL(/\/a(\/|\?|$)/, LONG);
    await setPhoneSignup("required");
    await page.context().clearCookies();
    await signIn();
    await page.waitForURL(/\/a(\/|\?|$)/, LONG);
  } finally {
    await deleteAuthUser(id);
  }
});
