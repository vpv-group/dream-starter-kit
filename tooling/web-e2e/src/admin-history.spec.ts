import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * History (docs/design/admin-navigation/PLAN.md §23.3): the settings globals,
 * Plans and Coupons keep their last 20 saves in Payload's Versions tab, and
 * each save records who made it (Last Changed By). Acts as the founder (an
 * admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

async function json<T>(
  res: Awaited<ReturnType<APIRequestContext["get"]>>,
): Promise<T> {
  const text = await res.text();
  if (!res.ok()) throw new Error(`${res.status()} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

async function versionRows(page: Page, path: string) {
  await page.goto(`/admin/${path}/versions`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  return page.locator("tbody tr");
}

test("Site Settings keeps each save; Community records who made it", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const me = await json<{ user: { id: number | string } }>(
    await page.request.get("/cms-api/users/me"),
  );
  // A harmless field: the Social tab's X handle.
  const before = await json<{ social?: { twitter?: string | null } }>(
    await page.request.get("/cms-api/globals/site-settings?depth=0"),
  );
  for (const handle of [`e2e-${Date.now()}`, before.social?.twitter ?? ""]) {
    await json(
      await page.request.post("/cms-api/globals/site-settings", {
        data: { social: { ...before.social, twitter: handle } },
      }),
    );
  }
  const rows = await versionRows(page, "globals/site-settings");
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  expect(await rows.count()).toBeGreaterThanOrEqual(2);

  // Saving a global with Last Changed By records the person (Community's
  // setting is saved unchanged, so other specs are unaffected).
  const community = await json<{ commentsNeedApproval?: boolean | null }>(
    await page.request.get("/cms-api/globals/community-settings?depth=0"),
  );
  await json(
    await page.request.post("/cms-api/globals/community-settings", {
      data: { commentsNeedApproval: community.commentsNeedApproval ?? false },
    }),
  );
  const saved = await json<{ lastModifiedBy?: number | string | null }>(
    await page.request.get("/cms-api/globals/community-settings?depth=0"),
  );
  expect(String(saved.lastModifiedBy)).toBe(String(me.user.id));
});

test("a plan keeps its versions", async ({ page }) => {
  test.setTimeout(150_000);
  const plan = await json<{ doc: { id: number | string } }>(
    await page.request.post("/cms-api/mod-billing-plans", {
      data: {
        name: `History Plan ${Date.now()}`,
        pricingType: "recurring",
        interval: "month",
        unitAmount: 900,
        currency: "usd",
        active: false,
        skipSync: true,
      },
    }),
  );
  await json(
    await page.request.patch(`/cms-api/mod-billing-plans/${plan.doc.id}`, {
      data: { description: "Changed once." },
    }),
  );

  const rows = await versionRows(
    page,
    `collections/mod-billing-plans/${plan.doc.id}`,
  );
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  expect(await rows.count()).toBeGreaterThanOrEqual(2);

  await page.request.delete(`/cms-api/mod-billing-plans/${plan.doc.id}`);
});
