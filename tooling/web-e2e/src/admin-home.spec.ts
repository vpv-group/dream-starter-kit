import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * The admin Home and Alerts (docs/design/admin-navigation/PLAN.md §18–§19):
 * Home is Payload's dashboard with the kit's widgets and the installed
 * modules' tiles; alerts come from the kit and the modules, show on Home, in
 * the Alerts popup and on /admin/alerts, and can be snoozed per person.
 *
 * Acts as the founder (an admin) on the seeded CMS. Serial: the alert this
 * creates, and the founder's snoozes, are shared state.
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });
test.describe.configure({ mode: "serial" });

const TITLE = `E2E failed push ${Date.now()}`;
let notificationId: number | string | undefined;

/** A failed push notification: the kit's own "needs attention" case. */
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({
    storageState: FOUNDER_STORAGE_STATE,
  });
  const res = await context.request.post("/cms-api/notifications", {
    data: { title: TITLE, body: "E2E", status: "failed" },
  });
  expect(res.ok(), await res.text()).toBe(true);
  notificationId = ((await res.json()) as { doc: { id: number | string } }).doc
    .id;
  await context.close();
});

test.afterAll(async ({ browser }) => {
  if (notificationId === undefined) return;
  const context = await browser.newContext({
    storageState: FOUNDER_STORAGE_STATE,
  });
  await context.request.delete(
    `/cms-api/notifications/${String(notificationId)}`,
  );
  // Leave the founder's alerts unsnoozed for the next run.
  await context.request.delete("/cms-api/payload-preferences/admin-alerts");
  await context.close();
});

const widget = (page: Page, title: string) =>
  page.locator(".kit-widget", {
    has: page.locator(".kit-widget__title", { hasText: title }),
  });
const tile = (page: Page, label: string) =>
  page.locator(".kit-stat", {
    has: page.locator(".kit-stat__label", { hasText: label }),
  });

test("Home shows what needs attention, the numbers and the setup guide", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto("/admin", { waitUntil: "networkidle", timeout: 90_000 });

  await expect(
    page.getByRole("heading", { name: "Home", level: 1 }),
  ).toBeVisible();

  // The kit's alert, as a short task with its count. Alerts are cached per
  // person for a minute, so give a just-created one time to appear.
  const attention = widget(page, "Needs Attention");
  await expect(async () => {
    await page.reload({ waitUntil: "networkidle" });
    await expect(
      attention.getByRole("link", { name: /Failed Push Notifications/ }),
    ).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 100_000, intervals: [10_000] });

  // The kit's tile and the modules' (billing, chat), drawn by the kit.
  for (const label of [
    "Members",
    "Active Subscriptions",
    "Monthly Revenue",
    "Chat Conversations",
  ]) {
    await expect(tile(page, label).locator(".kit-stat__value")).not.toBeEmpty();
  }

  // Setup: the account exists; a seeded plan counts; Stripe isn't connected.
  const setup = widget(page, "Finish Setting Up");
  await expect(
    setup.locator(".kit-setup__step--done", { hasText: "Create your account" }),
  ).toBeVisible();
  await expect(
    setup
      .locator(".kit-setup__step", { hasText: "Connect Stripe" })
      .getByRole("link", { name: "Connect", exact: true }),
  ).toBeVisible();

  // Payload's own list of collections is still there, below the widgets.
  await expect(
    page.locator(".dashboard .card", { hasText: "Posts" }).first(),
  ).toBeVisible();
});

test("the Alerts button lists alerts and links to all of them", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/admin/collections/posts", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  await page.locator(".kit-alerts-bell").click();
  const menu = page.locator(".kit-alerts-menu");
  await expect(
    menu.getByText(/push notifications? failed to send/),
  ).toBeVisible();
  await menu.getByRole("link", { name: /View All Alerts/ }).click();
  await page.waitForURL(/\/admin\/alerts$/);
  await expect(
    page.getByRole("heading", { name: "Alerts", level: 1 }),
  ).toBeVisible();
});

test("an alert can be snoozed and brought back", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/admin/alerts", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  const row = page.locator(".kit-alerts__row", {
    hasText: /push notifications? failed to send/,
  });
  await expect(row).toBeVisible();

  await row.getByText("Snooze", { exact: true }).click();
  await page.getByRole("button", { name: "Snooze 1 Day" }).click();
  await expect(row).toBeHidden({ timeout: 30_000 });

  // It moves to Snoozed, and leaves Home and the button's count.
  await page.getByRole("link", { name: /^Snoozed/ }).click();
  await page.waitForURL(/show=snoozed/);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Bring Back" }).click();
  await expect(row).toBeHidden({ timeout: 30_000 });

  await page.getByRole("link", { name: /^All/ }).click();
  await expect(row).toBeVisible();
});
