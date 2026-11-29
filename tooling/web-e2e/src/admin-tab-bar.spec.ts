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
  await expect(page).toHaveURL(/\/admin\/collections\/posts/);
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
  await expect(page).toHaveURL(/\/admin\/collections\/users/);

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

test("desktop keeps the header and sidebar, no bar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin", { waitUntil: "networkidle" });
  await expect(page.getByRole("navigation", { name: "Admin" })).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Assistant", exact: true }),
  ).toBeVisible();
});
