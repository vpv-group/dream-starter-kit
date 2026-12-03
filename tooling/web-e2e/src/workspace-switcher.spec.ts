import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { createConfirmedUser, deleteAuthUser, makeStaff } from "./helpers/db";
import { signInWithPasswordUI } from "./helpers/mailpit";

/**
 * The ONE workspace switcher and staff-managed client workspaces
 * (docs/WORKSPACES.md → The workspace switcher, Staff-managed workspaces),
 * in Teams mode (the `workspaces` project):
 *  1. staff create a client workspace from the sidebar
 *     switcher — it has no owner and staff don't join it — and land on its
 *     Members in staff mode, then invite a person as Owner;
 *  2. that person signs in, joins from "You've been invited" and owns it;
 *  3. staff find the workspace again, see the new owner, and go back to
 *     All workspaces. There is no separate header switcher.
 */
test.describe.configure({ mode: "serial", retries: 0 });

const stamp = Date.now();
const clientName = `Client ${stamp % 100000}`;
const ownerEmail = `client-owner+${stamp}@example.com`;
const staffEmail = `staff+${stamp}@example.com`;
const password = "password123!";
const users: string[] = [];

test.beforeAll(async () => {
  const staffId = await createConfirmedUser(staffEmail, password, "Staff");
  await makeStaff(staffId);
  users.push(
    staffId,
    await createConfirmedUser(ownerEmail, password, "Client Owner"),
  );
});

test.afterAll(async () => {
  for (const id of users) await deleteAuthUser(id);
});

/** Sign in as staff (lands in /admin), then open the app. */
async function asStaff(page: Page) {
  await signInWithPasswordUI(page, staffEmail, password);
  await page.waitForURL(/\/(admin|cms-setup|a)(?:[/?#]|$)/, {
    timeout: 60_000,
  });
  await page.goto("/a");
}

test.describe("staff", () => {
  test("create a client workspace and invite its owner", async ({ page }) => {
    test.setTimeout(180_000);
    await asStaff(page);
    // One switcher: the old header filter is gone.
    await expect(
      page.locator('[data-slot="workspace-view-switcher"]'),
    ).toHaveCount(0);
    const switcher = page.getByRole("button", { name: /switch workspace/i });
    await switcher.click();
    // Staff's Create a workspace makes one with no owner (they don't join).
    await page.getByRole("menuitem", { name: "Create a workspace" }).click();
    await page.getByLabel("Name").fill(clientName);
    await page.getByRole("button", { name: "Create workspace" }).click();

    // Members in staff mode for the new workspace.
    await page.waitForURL(/\/workspace$/, { timeout: 60_000 });
    await expect(page.getByRole("heading", { name: clientName })).toBeVisible();
    await expect(
      page.getByText(/managing this workspace as staff/),
    ).toBeVisible();
    await expect(switcher).toContainText(clientName);
    await expect(switcher).toContainText("Viewing as staff");

    await page.getByLabel("Email addresses").fill(ownerEmail);
    await page.getByRole("combobox", { name: "Role" }).click();
    await page.getByRole("option", { name: "Owner" }).click();
    await page.getByRole("button", { name: "Send invitation" }).click();
    // The invite shows under Pending invitations once the list refetches.
    await expect(page.getByText("No pending invitations.")).toHaveCount(0);
    await expect(page.getByText(ownerEmail).last()).toBeVisible();
  });
});

test("the invited person joins and owns the workspace", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithPasswordUI(page, ownerEmail, password);
  await page.waitForURL(/\/onboarding\/invites/, { timeout: 60_000 });
  await expect(page.getByText(clientName)).toBeVisible();
  await page.getByRole("button", { name: "Join" }).click();
  await page.waitForURL(/\/onboarding\/profile/, { timeout: 60_000 });
  // An owner also gets the owner-only steps (Invite, …): skip each.
  while (!page.url().includes("/onboarding/updates")) {
    const current = page.url();
    await page.getByRole("button", { name: "Do this later" }).click();
    await page.waitForURL((url) => url.toString() !== current);
  }
  await page.getByRole("button", { name: "Finish" }).click();
  await page.waitForURL(/\/a(?:[/?#]|$)/, { timeout: 30_000 });
  const switcher = page.getByRole("button", { name: /switch workspace/i });
  await expect(switcher).toContainText(clientName);
  await expect(switcher).toContainText("Owner");
});

test.describe("staff, afterwards", () => {
  test("find the workspace, see its owner, then view all", async ({ page }) => {
    test.setTimeout(120_000);
    await asStaff(page);
    const switcher = page.getByRole("button", { name: /switch workspace/i });
    await switcher.click();
    const cleared = page.waitForResponse(
      (r) => r.url().endsWith("/api/workspaces/view") && r.ok(),
    );
    // All workspaces heads the search list (an option, not a menu item).
    await page.getByRole("option", { name: "All workspaces" }).click();
    await expect(switcher).toContainText("All workspaces");
    await cleared;

    await switcher.click();
    // The menu's search box looks through every workspace.
    await page.getByPlaceholder("Search workspaces…").fill(clientName);
    // The switcher shows the pick at once; the view cookie is stored by the
    // POST, which /workspace below needs.
    const stored = page.waitForResponse(
      (r) => r.url().endsWith("/api/workspaces/view") && r.ok(),
    );
    await page.getByRole("option", { name: new RegExp(clientName) }).click();
    await expect(switcher).toContainText(clientName);
    await stored;

    await page.goto("/workspace");
    await expect(page.getByRole("heading", { name: clientName })).toBeVisible();
    await expect(page.getByText(ownerEmail).first()).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: /Role for Client Owner/ }),
    ).toHaveText("Owner");
  });
});
