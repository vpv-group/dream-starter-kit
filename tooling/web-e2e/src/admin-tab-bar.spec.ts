import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * The admin's bottom bar on phones (payload/components/nav/AdminTabBar,
 * like Shopify's): Search · Home, Content, People, ☰ · Assistant. Desktop
 * keeps the header and sidebar instead.
 *
 * Search sits where `next dev` draws its "N" badge, so the spec clicks it
 * with a dispatched event (production has no badge).
 */
test.use({
  storageState: FOUNDER_STORAGE_STATE,
  viewport: { width: 393, height: 852 },
});

/**
 * A click that changes page waits for `next dev` to render the next admin
 * page on the server. With the suite's workers sharing one dev server in CI,
 * that render can take longer than Playwright's 5s default (the trace shows
 * the click landing and the dev indicator on "Rendering…" until the expect
 * gives up), so these waits get the same headroom as the other admin specs.
 */
const NAVIGATION = { timeout: 30_000 };

test("the phone bar has the main tabs, the menu, search and the assistant", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/admin", { waitUntil: "networkidle" });
  const bar = page.getByRole("navigation", { name: "Admin" });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("link", { name: "Home" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // Content opens Posts and lights up.
  await bar.getByRole("link", { name: "Content" }).click();
  await expect(page).toHaveURL(/\/admin\/collections\/posts/, NAVIGATION);
  await expect(bar.getByRole("link", { name: "Content" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(bar.getByRole("link", { name: "People" })).toHaveAttribute(
    "href",
    "/admin/collections/users",
  );

  // ☰ opens the sidebar with Settings and close at the bottom.
  await bar.getByRole("button", { name: "Open Menu", exact: true }).click();
  await expect(page.locator("aside.nav")).toHaveClass(/nav--nav-open/);
  await expect(bar.getByRole("link", { name: "Settings" })).toBeVisible();
  await bar.getByRole("button", { name: "Close Menu", exact: true }).click();
  await expect(bar.getByRole("link", { name: "Home" })).toBeVisible();

  // Search filters the sidebar's links.
  await bar
    .getByRole("button", { name: "Search", exact: true })
    .dispatchEvent("click");
  await page.getByLabel("Search the admin").fill("users");
  const result = page
    .locator("#kit-admin-search-results")
    .getByRole("link", { name: "Users", exact: true });
  await expect(result).toBeVisible();
  await result.click();
  await expect(page).toHaveURL(/\/admin\/collections\/users/, NAVIGATION);

  // The assistant opens full screen; the bar steps aside.
  await bar.getByRole("button", { name: "Assistant", exact: true }).click();
  await expect(page.locator(".kit-assistant-dock")).toBeVisible();
  await expect(bar).toBeHidden();
  await page
    .locator(".kit-assistant-dock")
    .getByRole("button", { name: "Close" })
    .click();
  await expect(bar).toBeVisible();

  // Nothing is wider than the screen.
  const overflow = await page.evaluate<number>(
    "(document.scrollingElement || document.documentElement).scrollWidth - window.innerWidth",
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test("a list's header is its title, Create New and a ⋯ menu", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/admin/collections/media", { waitUntil: "networkidle" });
  const header = page.locator(".list-header");
  await expect(
    header
      .locator(".kit-list-actions")
      .getByRole("link", { name: "Create New" }),
  ).toBeVisible();
  // Payload's own buttons and view tabs are in the menu instead.
  await expect(header.locator(".default-list-view-tabs")).toBeHidden();
  await header.locator(".kit-list-actions__more").click();
  await expect(page.getByRole("button", { name: "Bulk Upload" })).toBeVisible();
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page).toHaveURL(
    /\/admin\/collections\/media\/trash/,
    NAVIGATION,
  );
  // In Trash, emptying it is never the primary button.
  await expect(
    header.locator(".kit-list-actions .btn--style-primary"),
  ).toHaveCount(0);
});

test("a module page's buttons fold into ⋯ on phones", async ({ page }) => {
  await page.goto("/admin/modules/chat", { waitUntil: "networkidle" });
  await expect(page.locator(".kit-settings__actions")).toBeHidden();
  await page.locator(".kit-settings__more .kit-list-actions__more").click();
  await expect(
    page.getByRole("link", { name: "Settings" }).last(),
  ).toBeVisible();
});

test("a page's end scrolls clear of the bar", async ({ page }) => {
  test.setTimeout(120_000);
  // Home is longer than the screen: its last card must come out from under
  // the bar. (Payload makes <body> one screen tall, so the bar's room has to
  // be part of the page, or the page ends behind the bar.)
  await page.goto("/admin", { waitUntil: "networkidle" });
  const bar = page.getByRole("navigation", { name: "Admin" });
  await expect(bar).toBeVisible();
  const lastCard = page.locator(".template-default__wrap .card").last();
  await expect(lastCard).toBeAttached();
  await expect
    .poll(async () => {
      // Each try scrolls: Home can still be growing as its widgets load.
      await page.evaluate(
        "window.scrollTo(0, document.documentElement.scrollHeight)",
      );
      const card = await lastCard.boundingBox();
      const top = (await bar.boundingBox())?.y;
      return card && top !== undefined ? card.y + card.height - top : null;
    })
    .toBeLessThanOrEqual(0);

  // A page shorter than the screen stays put, also under "Updates
  // available": the bar's room and the bar above the page add no scroll.
  await page.route("**/api/modules/outdated", (route) =>
    route.fulfill({
      json: {
        kit: { from: "2.0.0", to: "2.0.1", pr: null },
        modules: [],
        running: false,
        githubConnected: false,
        ops: [],
      },
    }),
  );
  await page.goto("/admin/collections/categories?search=no-such-category", {
    waitUntil: "networkidle",
  });
  await expect(page.locator(".kit-updates-alert")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate<number>(
        "document.documentElement.scrollHeight - window.innerHeight",
      ),
    )
    .toBeLessThanOrEqual(1);
});

test("desktop keeps the header and sidebar, no bar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin", { waitUntil: "networkidle" });
  await expect(page.getByRole("navigation", { name: "Admin" })).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Assistant", exact: true }),
  ).toBeVisible();
  // Lists keep Payload's own header.
  await page.goto("/admin/collections/media", { waitUntil: "networkidle" });
  await expect(page.locator(".kit-list-actions")).toHaveCount(0);
  await expect(page.locator(".default-list-view-tabs")).toBeVisible();
});
