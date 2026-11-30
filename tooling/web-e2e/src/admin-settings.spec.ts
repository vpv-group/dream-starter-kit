import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * The settings hub and module pages (docs/design/admin-navigation/PLAN.md
 * §20–§21): All Settings lists every place that configures the site;
 * Connections lists the installed connectors; a module has a page of its
 * own whose tabs lead to its lists and its settings; and turning a module
 * off asks first. Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

test("All Settings links the kit's settings, connections and modules", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/admin/settings", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  await expect(
    page.getByRole("heading", { name: "All Settings", level: 1 }),
  ).toBeVisible();
  const card = (title: string) =>
    page.locator(".kit-settings-card", {
      has: page.locator(".kit-settings-card__title", { hasText: title }),
    });
  for (const title of [
    "Site Settings",
    "Theme Settings",
    "Authentication",
    "Stripe Connector",
    "Billing",
    "AI Chat",
    "Updates",
  ]) {
    await expect(card(title).first()).toBeVisible();
  }

  // A connector isn't in the sidebar; it's listed under Connections.
  await card("Stripe Connector").click();
  await page.waitForURL(/\/admin\/connections$/);
  const stripe = page.locator(".kit-connection", {
    hasText: "Stripe Connector",
  });
  await expect(stripe).toContainText("Connects to: Stripe");
  await expect(stripe).toContainText("Used by Billing.");
});

test("a module's page leads to its lists and its settings", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // One page holds every module: an app with more than 10 (the list's
  // default page size) would push the Stripe row to page 2.
  await page.goto("/admin/collections/kit-modules?limit=100", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  // The list names connectors as such, with the module they plug into.
  const stripeRow = page.locator("tr", { hasText: "Stripe Connector" });
  await expect(stripeRow).toContainText("Connector");
  await expect(stripeRow).toContainText("Billing");

  await page.getByRole("link", { name: "Billing", exact: true }).click();
  await page.waitForURL(/\/admin\/modules\/billing$/);
  await expect(
    page.getByRole("heading", { name: "Billing", level: 1 }),
  ).toBeVisible();
  const tabs = page.locator(".kit-family-tabs");
  await expect(tabs.getByRole("link")).toHaveText([
    "Overview",
    "Plans",
    "Coupons",
    "Subscriptions",
    "Settings",
  ]);
  await expect(tabs.getByRole("link", { name: "Overview" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // Settings is the module's row: Payload's own document page, same tabs.
  await tabs.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL(/\/admin\/collections\/kit-modules\/[^/]+$/);
  await expect(
    page.locator(".kit-family-tabs").getByRole("link", { name: "Settings" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".step-nav")).toContainText("Settings");

  // The short address goes to the same place.
  await page.goto("/admin/modules/billing/settings");
  await page.waitForURL(/\/admin\/collections\/kit-modules\/[^/]+$/);
});

test("turning a module off asks first", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/admin/module-settings/reminders", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  const enabled = page.getByRole("checkbox", { name: "Enabled" });
  await expect(enabled).toBeChecked();
  await enabled.click();

  const dialog = page.locator(".confirmation-modal");
  await expect(
    dialog.getByRole("heading", { name: "Disable Reminders?" }),
  ).toBeVisible();
  // Cancel leaves it on, and nothing was saved.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(enabled).toBeChecked();
});

test("a module group can be pinned to the top of the sidebar", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/admin/modules/chat", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  const zoneLabels = page.locator("aside.nav .kit-nav__zone-label");
  await expect(zoneLabels).toHaveText(["Modules"]);

  // Pins are this person's own (their preferences).
  await page.getByRole("button", { name: "Pin to Sidebar" }).click();
  await expect(zoneLabels).toHaveText(["Pinned"], { timeout: 30_000 });
  // On the module's own page, its Overview link is the active one.
  await expect(page.locator("aside.nav #nav-overview-chat")).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByRole("button", { name: "Unpin" }).click();
  await expect(zoneLabels).toHaveText(["Modules"], { timeout: 30_000 });
});

test("AI Chat's page shows its numbers", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/admin/modules/chat", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  const tiles = page.locator(".kit-module__tiles");
  for (const label of ["Messages This Week", "Skills", "Channel Contacts"]) {
    await expect(tiles).toContainText(label, { timeout: 30_000 });
  }
});
