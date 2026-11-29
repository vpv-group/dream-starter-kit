import type { Browser, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { createConfirmedUser } from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { signInWithPasswordUI } from "./helpers/mailpit";

/**
 * Who sees what (docs/design/admin-navigation/PLAN.md §20.2, §25, Q9): an
 * editor works in Content, Community, Marketing and Channels but not People,
 * Commerce, Settings or System; an author sees Content only and writes their
 * own posts. The founder (an admin) gives each one their role.
 */
const PASSWORD = "Roles-Test-123!";

/** A new account with `role`, signed in on its own page. */
async function staffPage(
  browser: Browser,
  founder: Page,
  role: "editor" | "author",
): Promise<{ page: Page; email: string }> {
  const email = `e2e-${role}-${Date.now()}@test.local`;
  await createConfirmedUser(email, PASSWORD, `E2E ${role}`);
  // Saving the CMS row with a staff role links the account and grants
  // /admin (payload/hooks/invite-user.ts).
  const res = await founder.request.post("/cms-api/users", {
    data: { email, displayName: `E2E ${role}`, roles: [role] },
  });
  expect(res.ok(), await res.text()).toBeTruthy();

  const context = await browser.newContext();
  const page = await context.newPage();
  await signInWithPasswordUI(page, email, PASSWORD);
  await page.waitForURL(/\/(admin|a)(\/|$|\?)/, { timeout: 60_000 });
  await page.goto("/admin", { waitUntil: "networkidle", timeout: 90_000 });
  await expect(
    page.getByRole("heading", { name: "Home", level: 1 }),
  ).toBeVisible({ timeout: 60_000 });
  return { page, email };
}

/** The sidebar's group labels. */
async function groups(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const labels = page.locator("aside.nav .nav-group__label");
  await expect(labels.first()).toBeVisible({ timeout: 30_000 });
  return (await labels.allTextContents()).map((t) => t.trim());
}

test("an editor's sidebar leaves out the admin sections", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const founderContext = await browser.newContext({
    storageState: FOUNDER_STORAGE_STATE,
  });
  const founder = await founderContext.newPage();
  const { page } = await staffPage(browser, founder, "editor");

  const labels = await groups(page);
  expect(labels).toEqual(expect.arrayContaining(["Content", "Community"]));
  for (const hidden of ["People", "Commerce", "Settings", "System"]) {
    expect(labels).not.toContain(hidden);
  }

  // The raw API tab is for admins (PLAN §10.3).
  const posts = (await (
    await page.request.get("/cms-api/posts?limit=1&depth=0")
  ).json()) as { docs: { id: number | string }[] };
  if (posts.docs[0]) {
    await page.goto(`/admin/collections/posts/${posts.docs[0].id}`, {
      waitUntil: "networkidle",
      timeout: 90_000,
    });
    await expect(page.getByRole("link", { name: "Versions" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByRole("link", { name: "API", exact: true }),
    ).toHaveCount(0);
  }

  // And the settings themselves refuse an editor's save.
  const res = await page.request.post("/cms-api/globals/site-settings", {
    data: { copyright: "edited by an editor" },
  });
  expect(res.status()).toBe(403);
});

test("an author sees Content only and edits only their own posts", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const founderContext = await browser.newContext({
    storageState: FOUNDER_STORAGE_STATE,
  });
  const founder = await founderContext.newPage();
  const { page } = await staffPage(browser, founder, "author");

  expect(await groups(page)).toEqual(["Content"]);

  // Their own post: theirs whatever author they send.
  const mine = await page.request.post("/cms-api/posts", {
    data: { title: `Author post ${Date.now()}`, _status: "draft" },
  });
  expect(mine.ok(), await mine.text()).toBeTruthy();
  const { doc } = (await mine.json()) as { doc: { id: number | string } };
  const edit = await page.request.patch(`/cms-api/posts/${doc.id}`, {
    data: { title: "Edited by its author" },
  });
  expect(edit.ok()).toBeTruthy();

  // Someone else's post: not theirs to change.
  const others = (await (
    await founder.request.get("/cms-api/posts?limit=1&depth=0")
  ).json()) as { docs: { id: number | string }[] };
  const theirs = others.docs.find((p) => String(p.id) !== String(doc.id));
  if (theirs) {
    const denied = await page.request.patch(`/cms-api/posts/${theirs.id}`, {
      data: { title: "Not mine" },
    });
    expect(denied.status()).toBe(403);
  }
});
