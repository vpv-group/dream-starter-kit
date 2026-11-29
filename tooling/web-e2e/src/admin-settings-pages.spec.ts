import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Settings pages (docs/design/admin-navigation/PLAN.md §11.13, §11.18,
 * §11.21, §11.22): Push Notifications in Message · Audience · Schedule tabs
 * with the audience's reach, Authentication's Send Test Email, AI Settings
 * in tabs, the Site License card, status lines on All Settings, and the
 * row counts Uninstall shows. Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

const tabs = (page: Page) => page.locator(".tabs-field__tab-button");

async function open(page: Page, path: string) {
  await page.goto(`/admin/${path}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
}

test("a push notification is in tabs and shows who it reaches", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page, "collections/notifications/create");
  await expect(tabs(page)).toHaveText(["Message", "Audience", "Schedule"], {
    timeout: 30_000,
  });
  await tabs(page).filter({ hasText: "Audience" }).click();
  await expect(page.locator(".kit-push-reach")).toHaveText(
    /^Reaches [\d,]+ members?\.$/,
    { timeout: 30_000 },
  );
});

test("Authentication sends a test email to the admin", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "globals/authentication-settings");
  await expect(tabs(page).first()).toBeVisible({ timeout: 30_000 });
  await expect(tabs(page)).toContainText(["Methods", "Sign-Up", "Copy"]);
  await page.getByRole("button", { name: "Send Test Email" }).click();
  await expect(page.locator(".payload-toast-container")).toContainText(
    /Sent to .+@|limiting auth emails/,
    { timeout: 60_000 },
  );
});

test("AI Settings and the Site License are laid out by topic", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page, "globals/image-generation-settings");
  await expect(tabs(page)).toHaveText(["Image Generation", "Image Review"], {
    timeout: 30_000,
  });

  await open(page, "globals/dream-site");
  const card = page.locator(".kit-license");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText(/Active|Not Registered/);
  await expect(
    page.getByRole("button", { name: /^(Register|Report Now)$/ }),
  ).toBeVisible();
});

test("All Settings shows each page's state", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "settings");
  const line = (title: string) =>
    page
      .locator(".kit-settings-card", {
        has: page.locator(".kit-settings-card__title", { hasText: title }),
      })
      .locator(".kit-settings-card__line");
  await expect(line("Authentication")).toHaveText(/^Sign-in: /);
  await expect(line("AI Settings")).toHaveText(/Image generation is (on|off)/);
  await expect(line("Theme Settings")).toHaveText(
    /^(Published .+|The built-in theme)$/,
  );
});

test("Uninstall counts the module's rows first", async ({ page }) => {
  const res = await page.request.get("/api/modules/row-counts?slug=reminders");
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as {
    tables: { table: string; rows: number | null }[];
  };
  expect(body.tables.map((t) => t.table)).toEqual(["mod_reminders"]);
  expect(typeof body.tables[0]?.rows).toBe("number");
  const unknown = await page.request.get("/api/modules/row-counts?slug=nope");
  expect(unknown.status()).toBe(404);
});
