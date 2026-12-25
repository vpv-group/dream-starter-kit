import { fetchAuthUserByEmail, fetchProfile } from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { fetchAuthEmail } from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

/**
 * The name step after sign-up (docs/AUTH.md → Names and the steps after
 * sign-up): asked once when the sign-up method didn't collect names, resumed
 * if the person leaves, and kept in step with /admin both ways.
 */
test("a passwordless sign-up is asked for a name, which admin shows and can edit", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const stamp = `${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
  const email = `e2e+names-${stamp}@example.com`;

  await page.goto("/sign-up");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.locator('input[type="email"]').fill(email);
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: /^Email me a/ }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible({ timeout: 30_000 });
  const { link } = await fetchAuthEmail(email);
  await page.goto(link);

  const heading = page.getByRole("heading", { name: "What’s your name?" });
  await expect(heading).toBeVisible({ timeout: 60_000 });
  // Leaving halfway resumes here.
  await page.goto("/a");
  await expect(heading).toBeVisible({ timeout: 60_000 });

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Enter your first name")).toBeVisible();
  await page.getByLabel("First name").fill("Grace");
  await page.getByLabel("Last name").fill("Hopper");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/a(\/|\?|$)/, { timeout: 60_000 });

  const id = (await fetchAuthUserByEmail(email))?.id ?? "";
  const saved = await fetchProfile(id);
  expect(saved).toMatchObject({
    first_name: "Grace",
    last_name: "Hopper",
    display_name: "Grace Hopper",
  });
  expect(saved?.signup_completed_at).toBeTruthy();

  // Asked once.
  await page.goto("/welcome/name");
  await page.waitForURL(/\/a(\/|\?|$)/, { timeout: 60_000 });

  const admin = await browser.newContext({
    storageState: FOUNDER_STORAGE_STATE,
  });
  try {
    const query = `/cms-api/users?depth=0&where[supabaseUserId][equals]=${id}`;
    const readUser = async () => {
      const res = await admin.request.get(query);
      const { docs } = (await res.json()) as {
        docs: Record<string, unknown>[];
      };
      return docs[0];
    };
    await expect(async () => {
      expect(await readUser()).toMatchObject({
        firstName: "Grace",
        lastName: "Hopper",
      });
    }).toPass({ timeout: 30_000 });

    const user = await readUser();
    const edited = await admin.request.patch(
      `/cms-api/users/${String(user?.id)}`,
      { data: { lastName: "Murray" } },
    );
    expect(edited.ok()).toBeTruthy();
    expect(await fetchProfile(id)).toMatchObject({
      last_name: "Murray",
      display_name: "Grace Murray",
    });
    expect(await readUser()).toMatchObject({ displayName: "Grace Murray" });
  } finally {
    await admin.close();
  }
});
