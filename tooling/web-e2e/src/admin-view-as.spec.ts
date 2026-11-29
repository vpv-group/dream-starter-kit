import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Users → ⋯ → View as User (docs/design/admin-navigation/PLAN.md §11.27,
 * read-only): an admin sees what a member sees, without signing in as them;
 * staff accounts are refused. Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

async function json<T>(
  res: Awaited<ReturnType<APIRequestContext["get"]>>,
): Promise<T> {
  const text = await res.text();
  if (!res.ok()) throw new Error(`${res.status()} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

test("an admin views a member's account read-only", async ({ page }) => {
  test.setTimeout(150_000);
  const stamp = `${Date.now()}`;
  const email = `e2e-viewed-${stamp}@test.local`;
  const member = await json<{ doc: { id: number | string } }>(
    await page.request.post("/cms-api/users", {
      data: { email, displayName: `Viewed ${stamp}`, roles: ["member"] },
    }),
  );

  // The member's page offers it in the ⋯ menu.
  await page.goto(`/admin/collections/users/${member.doc.id}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  await page.locator(".doc-controls__popup .popup-button").click();
  await page.getByRole("link", { name: "View as User" }).click();
  await page.waitForURL(new RegExp(`/admin/view-as/${member.doc.id}$`), {
    timeout: 60_000,
  });

  await expect(
    page.getByRole("heading", { level: 1, name: /^Viewing as / }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Read-only", { exact: true })).toBeVisible();
  await expect(page.locator(".kit-view-as")).toContainText(email);
  for (const panel of [
    "Account",
    "Profile",
    "Tags",
    "Workspaces",
    "Activity",
  ]) {
    await expect(
      page.locator(".kit-view-as__panel h2", { hasText: panel }),
    ).toBeVisible();
  }
});

test("a staff account can't be viewed", async ({ page }) => {
  test.setTimeout(120_000);
  const me = await json<{ user: { id: number | string } }>(
    await page.request.get("/cms-api/users/me"),
  );
  await page.goto(`/admin/view-as/${me.user.id}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  await expect(page.locator(".kit-settings__empty")).toContainText(
    "This is a staff account.",
    { timeout: 60_000 },
  );
  await expect(page.locator(".kit-view-as")).toHaveCount(0);
});
