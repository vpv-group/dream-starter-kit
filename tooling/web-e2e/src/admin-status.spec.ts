import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * A record's status beside its controls (wireframes W12, W17, W19): Users
 * (Account Status), Reports and Push Notifications have no drafts, so the
 * kit shows their status as a pill where Payload shows a draft's.
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

test("a user and a push notification show their status", async ({ page }) => {
  test.setTimeout(150_000);
  const me = (await (await page.request.get("/cms-api/users/me")).json()) as {
    user: { id: number | string };
  };
  await page.goto(`/admin/collections/users/${me.user.id}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  await expect(page.locator(".kit-status-pill")).toHaveText("Active", {
    timeout: 30_000,
  });

  await page.goto("/admin/collections/notifications/create", {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  await expect(page.locator(".kit-status-pill")).toHaveText("Draft", {
    timeout: 30_000,
  });
});
