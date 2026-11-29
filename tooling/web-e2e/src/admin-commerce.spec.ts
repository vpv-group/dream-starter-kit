import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Commerce record actions (docs/design/admin-navigation/PLAN.md §11.12,
 * decisions Q4/Q5): Plans in Details · Pricing · Subscriptions tabs with a
 * "Was …" hint under a changed price; Coupons with a copyable Code column
 * and a Redemptions tab; Manage in Billing on a user's Subscriptions tab.
 * Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

async function json<T>(
  res: Awaited<ReturnType<APIRequestContext["get"]>>,
): Promise<T> {
  const text = await res.text();
  if (!res.ok()) throw new Error(`${res.status()} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

async function open(page: Page, path: string) {
  await page.goto(`/admin/${path}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
}

const tab = (page: Page, label: string) =>
  page.locator(".tabs-field__tab-button", { hasText: label });

test("a plan's tabs, and the hint under a changed price", async ({ page }) => {
  test.setTimeout(150_000);
  const plan = await json<{ doc: { id: number | string } }>(
    await page.request.post("/cms-api/mod-billing-plans", {
      data: {
        name: `Commerce Plan ${Date.now()}`,
        pricingType: "recurring",
        interval: "month",
        unitAmount: 4900,
        currency: "usd",
        active: false,
        skipSync: true,
      },
    }),
  );
  await json(
    await page.request.patch(`/cms-api/mod-billing-plans/${plan.doc.id}`, {
      data: { skipSync: false, syncStatus: "synced" },
    }),
  );

  await open(page, `collections/mod-billing-plans/${plan.doc.id}`);
  for (const label of ["Details", "Pricing", "Subscriptions"]) {
    await expect(tab(page, label)).toBeVisible({ timeout: 30_000 });
  }
  await tab(page, "Pricing").click();
  await page.locator("#field-unitAmount").fill("5900");
  await expect(page.locator(".kit-price-hint")).toContainText("Was 4900");

  await page.request.delete(`/cms-api/mod-billing-plans/${plan.doc.id}`);
});

test("Coupons show a copyable code and a Redemptions tab", async ({ page }) => {
  test.setTimeout(150_000);
  const code = `E2E${Date.now()}`;
  const coupon = await json<{ doc: { id: number | string } }>(
    await page.request.post("/cms-api/mod-billing-coupons", {
      data: {
        name: `Commerce Coupon ${code}`,
        discountType: "percent_off",
        value: 10,
        duration: "once",
        code,
        active: false,
        skipSync: true,
      },
    }),
  );

  await open(page, "collections/mod-billing-coupons");
  const row = page.locator("tbody tr", { hasText: code });
  await expect(row.locator(".kit-copy-cell code")).toHaveText(code, {
    timeout: 30_000,
  });
  await expect(row.locator(".kit-copy-cell button")).toBeVisible();

  await open(page, `collections/mod-billing-coupons/${coupon.doc.id}`);
  await tab(page, "Redemptions").click();
  await expect(page.locator(".field-type.join")).toBeVisible({
    timeout: 30_000,
  });

  await page.request.delete(`/cms-api/mod-billing-coupons/${coupon.doc.id}`);
});

test("a user's Subscriptions tab links to billing's support view", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const me = await json<{
    user: { id: number | string; supabaseUserId: string };
  }>(await page.request.get("/cms-api/users/me"));

  await open(page, `collections/users/${me.user.id}`);
  await tab(page, "Subscriptions").click();
  const link = page.getByRole("link", { name: "Manage in Billing" });
  await expect(link).toBeVisible({ timeout: 30_000 });
  await expect(link).toHaveAttribute(
    "href",
    `/billing?account=user:${me.user.supabaseUserId}`,
  );
});
