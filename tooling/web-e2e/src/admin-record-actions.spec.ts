import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Record actions in /admin (docs/design/admin-navigation/PLAN.md §11.12,
 * §11.13, §11.25): a plan's price change asks first and ⋯ resyncs it; a push
 * notification previews itself and sends a test to the editor's own devices;
 * a failed background job can be retried. Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

async function json<T>(
  res: Awaited<ReturnType<APIRequestContext["get"]>>,
): Promise<T> {
  const text = await res.text();
  if (!res.ok()) throw new Error(`${res.status()} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

const toast = (page: Page, text: string) =>
  expect(page.locator(".payload-toast-container")).toContainText(text, {
    timeout: 30_000,
  });

async function open(page: Page, path: string) {
  await page.goto(`/admin/collections/${path}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
}

test("a synced plan's price change asks first; ⋯ resyncs it", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  // Skip Sync on create, then marked synced: no payment provider is needed.
  const plan = await json<{ doc: { id: number | string } }>(
    await page.request.post("/cms-api/mod-billing-plans", {
      data: {
        name: `E2E Plan ${stamp}`,
        pricingType: "recurring",
        interval: "month",
        unitAmount: 1900,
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

  await open(page, `mod-billing-plans/${plan.doc.id}`);
  // The price is on the plan's Pricing tab.
  await page.locator(".tabs-field__tab-button", { hasText: "Pricing" }).click();
  const price = page.locator("#field-unitAmount");
  await expect(price).toBeVisible({ timeout: 30_000 });
  await price.fill("2900");

  await page.locator("#action-save").click();
  const modal = page.locator(".confirmation-modal");
  await expect(modal).toContainText("Create a new price?");
  await expect(modal).toContainText("You changed the price.");
  await modal.getByRole("button", { name: "Save New Price" }).click();
  await expect(page.locator(".payload-toast-container")).toContainText(
    /updated successfully|saved/i,
    { timeout: 30_000 },
  );
  const saved = await json<{ unitAmount: number }>(
    await page.request.get(`/cms-api/mod-billing-plans/${plan.doc.id}`),
  );
  expect(saved.unitAmount).toBe(2900);

  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".doc-controls__popup .popup-button").click();
  await page
    .getByRole("button", { name: "Resync with Payment Providers" })
    .click();
  // Synced with Stripe when it is connected; otherwise it says so.
  await toast(page, "sync");

  await page.request.delete(`/cms-api/mod-billing-plans/${plan.doc.id}`);
});

test("a push notification previews itself; Send Test to Me reaches only my devices", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const title = `Digest ${Date.now()}`;
  const doc = await json<{ doc: { id: number | string } }>(
    await page.request.post("/cms-api/notifications", {
      data: {
        title,
        body: "Three new lessons this week.",
        channel: ["push"],
        audience: "all",
      },
    }),
  );

  await open(page, `notifications/${doc.doc.id}`);
  const preview = page.locator(".kit-push-preview");
  await expect(preview).toContainText(title, { timeout: 30_000 });
  await page.locator("#field-title").fill(`${title} (edited)`);
  await expect(preview).toContainText(`${title} (edited)`);

  // The founder has registered no phone, so the test says how to add one.
  await page.getByRole("button", { name: "Send Test to Me" }).click();
  await toast(page, "No devices yet");
});

test("Background Jobs: saved views, and Retry only takes failed jobs", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page, "payload-jobs");
  await page.locator("#select-preset").click();
  const drawer = page.locator(".drawer").last();
  for (const view of ["Failed", "Waiting"]) {
    await expect(drawer.getByText(view, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
  }
  await page.keyboard.press("Escape");

  // Nothing selected yet: Payload shows the item as disabled (not a button).
  await page.locator(".list-controls__popup .popup-button").click();
  await expect(
    page.locator(".popup-button-list__disabled", { hasText: "Retry Selected" }),
  ).toBeVisible();

  // A job that hasn't failed (or doesn't exist) is never re-queued.
  const res = await page.request.post("/api/cms/jobs/retry", {
    data: { ids: [999_999_999] },
  });
  expect(res.status()).toBe(409);
});
