import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * The /admin sidebar (docs/design/admin-navigation/PLAN.md §5): Home, the
 * kit's sections in a fixed order, a "Modules" zone with one group per module
 * that has its own pages, then Settings and System. Acts as the founder (an
 * admin), on the seeded CMS with the five first-party modules installed.
 */
test.use({
  storageState: FOUNDER_STORAGE_STATE,
  viewport: { width: 1600, height: 900 },
});

const nav = (page: Page) => page.locator("aside.nav");
const group = (page: Page, label: string) =>
  nav(page).locator(".nav-group", {
    has: page.locator(".nav-group__label", { hasText: label }),
  });
/**
 * Load an admin page with the sidebar open. Payload keeps it open from 1441 px
 * up (the viewport above) unless the user closed it, which it remembers.
 */
async function openAdmin(page: Page, path: string) {
  await page.goto(path, { waitUntil: "networkidle", timeout: 90_000 });
  const open = nav(page).and(page.locator(".nav--nav-open"));
  if ((await open.count()) === 0) {
    await page.getByRole("button", { name: "Open Menu" }).click();
  }
  await expect(open).toBeVisible();
}
const linksIn = (page: Page, label: string) =>
  group(page, label).locator(".nav__link-label").allTextContents();

test("the sidebar lists the kit's sections in order", async ({ page }) => {
  test.setTimeout(120_000);
  await openAdmin(page, "/admin");

  await expect(nav(page).locator("#nav-home")).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The kit's sections, in this order. An app's own modules may add groups
  // between them (and an app may remove AI Chat), so only the kit's labels
  // that are there are compared, and the core sections must be.
  const kitSections = [
    "Content",
    "Community",
    "People",
    "Commerce",
    "Marketing",
    "Channels",
    "AI Chat",
    "Settings",
    "System",
  ];
  await expect(nav(page).locator(".nav-group__label").first()).toBeVisible();
  const labels = await nav(page).locator(".nav-group__label").allTextContents();
  const shown = labels
    .map((l) => l.trim())
    .filter((l) => kitSections.includes(l));
  expect(shown).toEqual(kitSections.filter((l) => shown.includes(l)));
  for (const core of ["Content", "People", "Settings", "System"]) {
    expect(shown).toContain(core);
  }

  // A module that asks for a section lands there, with its settings link.
  // Only billing's links are checked (in order): a site's own modules may
  // add lists to the same section (Dream's modules registry does).
  await group(page, "Commerce").getByRole("button").click();
  const billingLinks = [
    "Plans",
    "Coupons",
    "Subscriptions",
    "Billing Settings",
  ];
  expect(
    (await linksIn(page, "Commerce")).filter((l) => billingLinks.includes(l)),
  ).toEqual(billingLinks);

  // Opening a group closes the one that was open.
  await group(page, "Content").getByRole("button").click();
  await expect(group(page, "Commerce").getByRole("button")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  // Lessons has no link of its own: it lives under Series.
  const content = await linksIn(page, "Content");
  expect(content.slice(0, 3)).toEqual(["Posts", "Videos", "Audio"]);
  expect(content).not.toContain("Lessons");
});

test("a child page keeps its parent's link active", async ({ page }) => {
  test.setTimeout(120_000);
  await openAdmin(page, "/admin/collections/lessons");

  const series = group(page, "Content").locator(".nav__link", {
    hasText: "Series",
  });
  await expect(series).toHaveAttribute("aria-current", "page");
  await expect(group(page, "Content").getByRole("button")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

test("the gear menu links All Settings, Modules, Updates and Your Account", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openAdmin(page, "/admin");
  await page.locator(".settings-menu-button").getByRole("button").click();
  for (const name of ["All Settings", "Modules", "Updates", "Your Account"]) {
    await expect(
      page.locator(".popup__content").getByRole("link", { name, exact: true }),
    ).toBeVisible();
  }
});
