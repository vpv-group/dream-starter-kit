import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Saved views and Group By on the admin's lists
 * (docs/design/admin-navigation/PLAN.md §23.1–§23.2): Payload's own Presets
 * and Group By controls, the shared views the seed creates, and the row of
 * numbers a module puts above its list. Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

/**
 * Open a list with no saved view applied. Payload remembers the view a
 * person picked for each list, so a view left on by an earlier run (or
 * another spec) is cleared first.
 */
async function openList(page: Page, slug: string) {
  // An exception in the browser replaces the whole admin with Next's "This
  // page couldn't load" screen, which keeps no trace of what was thrown. Keep
  // the exception, and fail with it at once instead of waiting for a list
  // that can't appear.
  const errors: string[] = [];
  const onError = (error: Error) => errors.push(error.stack ?? error.message);
  page.on("pageerror", onError);
  await page.goto(`/admin/collections/${slug}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  const toggler = page.locator("#select-preset");
  const crashed = page.getByRole("heading", { name: /page couldn.t load/ });
  await expect(toggler.or(crashed)).toBeVisible({ timeout: 30_000 });
  expect(
    await crashed.isVisible(),
    `the admin crashed on load:\n${errors.join("\n\n") || "(no exception reported)"}`,
  ).toBe(false);
  page.off("pageerror", onError);
  // Retried: the control only responds once the list has hydrated.
  await expect(async () => {
    if ((await toggler.textContent())?.includes("Select Preset")) return;
    await page.locator("#clear-preset").click({ timeout: 5_000 });
    await expect(toggler).toContainText("Select Preset", { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
}

test("the Users list offers the seeded shared views and Group By", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openList(page, "users");
  await expect(page.getByRole("button", { name: "Group by" })).toBeVisible();

  // Looked at, not picked: other specs use this list as the same founder.
  await page.locator("#select-preset").click();
  const drawer = page.locator(".drawer").last();
  for (const title of ["Members", "Staff", "Invited", "Suspended"]) {
    await expect(drawer.getByText(title, { exact: true })).toBeVisible();
  }
});

test("a seeded shared view filters its list", async ({ page }) => {
  test.setTimeout(120_000);
  await openList(page, "reports");
  await page.locator("#select-preset").click();
  await page
    .locator(".drawer")
    .last()
    .getByText("Open", { exact: true })
    .click();

  // The view is applied: its name replaces "Select Preset", and it can be
  // cleared again.
  await expect(page.locator(".drawer")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("#select-preset")).toContainText("Open", {
    timeout: 30_000,
  });
  await page.locator("#clear-preset").click();
  await expect(page.locator("#select-preset")).toContainText("Select Preset", {
    timeout: 30_000,
  });
});

test("billing puts its numbers above the Subscriptions list", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/admin/collections/mod-billing-subscriptions", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  const stats = page.locator(".kit-list-stat");
  await expect(stats.locator(".kit-list-stat__label")).toHaveText([
    "Active",
    "Trialing",
    "Canceling",
    "Past Due",
  ]);
  // Each number opens that slice of the list.
  await stats.filter({ hasText: "Past Due" }).click();
  await page.waitForURL(
    /where\[status\]\[equals\]=past_due|where%5Bstatus%5D%5Bequals%5D=past_due/,
  );
});

test("Modules and Private Feeds have their own saved views", async ({
  page,
}) => {
  test.setTimeout(150_000);
  for (const [list, titles] of [
    ["kit-modules", ["Enabled", "Disabled"]],
    ["feed-tokens", ["Active", "Revoked"]],
  ] as const) {
    await openList(page, list);
    await page.locator("#select-preset").click();
    const drawer = page.locator(".drawer").last();
    for (const title of titles) {
      await expect(drawer.getByText(title, { exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
  }
});

test("Background Jobs shows why a job failed", async ({ page }) => {
  test.setTimeout(120_000);
  await openList(page, "payload-jobs");
  // The list may be empty (a fresh site), so check the column itself: it
  // is one of the list's columns, shown by default (the cell text is
  // unit-tested in lib/admin/jobs.test.ts).
  await page.getByRole("button", { name: "Columns" }).click();
  await expect(
    page.locator(".pill-selector__pill--selected", { hasText: /^Error$/ }),
  ).toHaveCount(1, { timeout: 30_000 });
});
