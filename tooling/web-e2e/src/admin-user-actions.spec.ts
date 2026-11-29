import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Users list actions (docs/design/admin-navigation/PLAN.md §11.2): Add Tag
 * to Selected, Resend Invites to Selected and Backfill Users, each behind a
 * confirmation; and the report's ⋯ View Target and Copy Report ID. Acts as
 * the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

async function json<T>(
  res: Awaited<ReturnType<APIRequestContext["get"]>>,
): Promise<T> {
  const text = await res.text();
  if (!res.ok()) throw new Error(`${res.status()} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

const toast = (page: Page, text: string | RegExp) =>
  expect(page.locator(".payload-toast-container")).toContainText(text, {
    timeout: 60_000,
  });

async function openUsers(page: Page, search: string) {
  await page.goto(
    `/admin/collections/users?search=${encodeURIComponent(search)}`,
    { waitUntil: "networkidle", timeout: 90_000 },
  );
}

async function invitedMember(page: Page, stamp: string) {
  const email = `e2e-actions-${stamp}@test.local`;
  const { doc } = await json<{ doc: { id: number | string } }>(
    await page.request.post("/cms-api/users", {
      data: { email, displayName: `Actions ${stamp}`, roles: ["member"] },
    }),
  );
  return { id: doc.id, email };
}

test("Add Tag and Resend Invites act on the selected users", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const stamp = `${Date.now()}`;
  const member = await invitedMember(page, stamp);

  await openUsers(page, member.email);
  const row = page.locator("tbody tr", { hasText: member.email });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.locator('input[type="checkbox"]').check();

  const menu = () => page.locator(".list-controls__popup .popup-button");
  await menu().click();
  await page.getByRole("button", { name: "Add Tag to Selected" }).click();
  const tagModal = page.locator(".confirmation-modal");
  await tagModal.locator("input").fill(`VIP ${stamp}`);
  await tagModal.getByRole("button", { name: "Add Tag" }).click();
  await toast(page, `Tagged 1 user “VIP ${stamp}”.`);
  const tags = await json<{ tags: { name: string }[] }>(
    await page.request.get(`/api/cms/user-tags?docId=${member.id}`),
  );
  expect(tags.tags.map((t) => t.name)).toContain(`VIP ${stamp}`);

  // Fresh list (the tag action refreshed it), then select again.
  await openUsers(page, member.email);
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.locator('input[type="checkbox"]').check();
  await menu().click();
  await page
    .getByRole("button", { name: "Resend Invites to Selected" })
    .click();
  await page
    .locator(".confirmation-modal")
    .getByRole("button", { name: "Resend Invites" })
    .click();
  await toast(page, /invites? sent/);
});

test("Backfill Users asks first, then reports what it checked", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openUsers(page, "");
  await page.locator(".list-controls__popup .popup-button").click();
  await page.getByRole("button", { name: "Backfill Users" }).click();
  const modal = page.locator(".confirmation-modal");
  await expect(modal).toContainText("Backfill users?");
  await modal.getByRole("button", { name: "Backfill Users" }).click();
  await toast(page, /Checked \d+ accounts?\. Users is up to date\./);
});
