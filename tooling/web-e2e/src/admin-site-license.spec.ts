import type { Page } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { setSiteDetails, setSiteKey } from "./helpers/site-key";
import { expect, test } from "./helpers/test";

/**
 * System → Site License, side panel (docs/MODULES.md → Site license): what
 * the registry says about the site. A localhost deployment never registers,
 * so the spec stores what register and the check-in would store from the
 * registry's reply (their parsing is unit tested in site-core.test.ts), and
 * checks the panel with and without those details. Serial: the dream-site
 * row is shared with the Updates and Connections specs.
 */

const SITE_KEY = "dsk_e2e_site_key";

test.describe.configure({ mode: "serial" });
test.use({ storageState: FOUNDER_STORAGE_STATE });

test.beforeAll(() => setSiteKey(SITE_KEY));
test.afterAll(() => {
  setSiteDetails(null);
  setSiteKey(null);
});

async function openLicense(page: Page) {
  await page.goto("/admin/globals/dream-site", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  const card = page.locator(".kit-license");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("Active");
  return card;
}

test("without registry details the panel is as before", async ({ page }) => {
  test.setTimeout(120_000);
  setSiteDetails(null);
  const card = await openLicense(page);
  await expect(card.getByTestId("site-kind")).toHaveCount(0);
  await expect(card.getByTestId("site-detail")).toHaveCount(0);
  await expect(card.getByTestId("site-connections")).toHaveCount(0);
});

test("production on the owner's plan, with the connections summary", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Run the connections checks once, so the panel reads the cached run.
  await page.goto("/admin/connections", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  setSiteDetails({
    siteKind: "production",
    licenseSource: "owner_plan",
    licenseUntil: "2027-03-01T00:00:00Z",
  });
  const card = await openLicense(page);
  await expect(card.getByTestId("site-kind")).toHaveText("Production");
  await expect(card.getByTestId("site-detail")).toHaveText([
    "License: your plan until Mar 1, 2027",
  ]);
  const link = card.getByTestId("site-connections").getByRole("link");
  await expect(link).toHaveText(/^\d+ of \d+ connected/);
  await expect(link).toHaveAttribute("href", "/admin/connections");
});

test("staging names its production site; free and assigned licenses", async ({
  page,
}) => {
  test.setTimeout(120_000);
  setSiteDetails({
    siteKind: "staging",
    licenseSource: "assigned",
    productionDomain: "www.acme-e2e.com",
  });
  let card = await openLicense(page);
  await expect(card.getByTestId("site-kind")).toHaveText("Staging");
  await expect(card.getByTestId("site-detail")).toHaveText([
    "Staging site for www.acme-e2e.com",
    "License: assigned from another account",
  ]);

  setSiteDetails({ siteKind: "production", licenseSource: "free" });
  card = await openLicense(page);
  await expect(card.getByTestId("site-detail")).toHaveText(["License: Free"]);
});
