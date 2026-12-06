import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import {
  createConfirmedUser,
  createWorkspace,
  deleteAuthUser,
  deleteWorkspace,
  makeStaff,
  signInWithPasswordUI,
} from "@acme/web-e2e/helpers";

/**
 * The customizable dashboard at /a (modules/dashboard; reference/wireframes.md
 * in its skill): the default layout, Customize (move, resize, remove, add),
 * saving and Reset, one layout per workspace, the read-only "Preview as
 * member", and the /a/dashboard redirect.
 *
 * Every test signs in its own fresh person, so nobody starts with a saved
 * layout. Nothing here sets the site-wide staff default: it would change /a
 * for every spec running in parallel. Which layout wins (yours → staff
 * default → module defaults) and the audience / access filters are unit
 * tests (tests/layout.test.ts).
 */
const PASSWORD = "password123";

/** The bundled widgets in their default order (`default.order`). */
const DEFAULT_ORDER = [
  "billing:main",
  "notifications:main",
  "chat:main",
  "reminders:main",
  "dashboard:welcome",
  // Notes uses deprecated `widgets` → memberWidgets id "main" at order 100.
  "notes:main",
];

const cells = (page: Page) => page.locator("[data-widget]");
const cell = (page: Page, key: string) =>
  page.locator(`[data-widget="${key}"]`);

/** The widget keys on /a, in the order they're laid out. */
async function keys(page: Page): Promise<string[]> {
  return cells(page).evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-widget") ?? ""),
  );
}

/** Keys from DEFAULT_ORDER, in DEFAULT_ORDER's order, that `list` has. */
function knownIn(list: string[]): string[] {
  return DEFAULT_ORDER.filter((k) => list.includes(k));
}

async function openDashboard(page: Page) {
  await page.goto("/a");
  await expect(cell(page, "dashboard:welcome")).toBeVisible({
    timeout: 60_000,
  });
  // Hydration before clicking Customize (a click before React attaches is lost).
  await page.waitForLoadState("networkidle");
}

async function customize(page: Page) {
  await page.getByRole("button", { name: "Customize" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
}

/** Done, and wait for the layout to be saved. */
async function saveLayout(page: Page) {
  const saved = page.waitForResponse(
    (r) =>
      r.url().includes("/rest/v1/mod_dashboard_layouts") &&
      r.request().method() === "POST" &&
      r.ok(),
  );
  await page.getByRole("button", { name: "Done" }).click();
  await saved;
}

/** A widget's title, from its options button (Customize mode). */
async function titleOf(page: Page, key: string): Promise<string> {
  const label = await cell(page, key)
    .getByRole("button", { name: / options$/ })
    .getAttribute("aria-label");
  if (!label) throw new Error(`no options button on ${key}`);
  return label.replace(/ options$/, "");
}

async function widgetMenu(page: Page, title: string): Promise<Locator> {
  await page.getByRole("button", { name: `${title} options` }).click();
  return page.getByRole("menu");
}

test.describe("a member", () => {
  let userId: string | undefined;

  test.beforeEach(async ({ page }) => {
    const email = `e2e+dashboard-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
    userId = await createConfirmedUser(email, PASSWORD, "E2E Dashboard");
    await signInWithPasswordUI(page, email, PASSWORD);
    await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
  });

  test.afterEach(async () => {
    if (userId) await deleteAuthUser(userId);
    userId = undefined;
  });

  test("customizes /a, keeps it after a reload, and resets it", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await openDashboard(page);

    // The module defaults: by `default.order`, Welcome wide (2×1).
    // An app's own modules may add widgets: only the bundled ones are
    // checked, in their default order.
    const initial = await keys(page);
    expect(initial.filter((k) => DEFAULT_ORDER.includes(k))).toEqual(
      knownIn(initial),
    );
    expect(initial.length).toBeGreaterThanOrEqual(2);
    await expect(cell(page, "dashboard:welcome")).toHaveAttribute(
      "data-size",
      "2x1",
    );

    await customize(page);

    // Resize: Welcome to 1×1.
    const menu = await widgetMenu(page, "Welcome");
    await menu.getByRole("menuitemradio", { name: "Small (1×1)" }).click();
    await expect(cell(page, "dashboard:welcome")).toHaveAttribute(
      "data-size",
      "1x1",
    );

    // Move: the second widget one place left, with the keyboard (dnd-kit).
    // At Desktop Chrome's 1280px the grid has four columns, so the first two
    // 1×1 widgets share the top row.
    const [a, b] = await keys(page);
    if (!a || !b) throw new Error("fewer than two widgets on /a");
    await page
      .getByRole("button", { name: `Move ${await titleOf(page, b)}` })
      .focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(300);
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(300);
    await page.keyboard.press("Space");
    await expect
      .poll(async () => (await keys(page)).slice(0, 2))
      .toEqual([b, a]);

    // Remove the first widget, then add it back: it goes at the end.
    const first = (await keys(page))[0];
    if (!first) throw new Error("no widgets on /a");
    const title = await titleOf(page, first);
    await (
      await widgetMenu(page, title)
    )
      .getByRole("menuitem", { name: "Remove" })
      .click();
    await expect(cell(page, first)).toHaveCount(0);

    await page.getByRole("button", { name: "Add widget" }).click();
    const sheet = page.getByRole("dialog", { name: "Add a widget" });
    await sheet.getByRole("button", { name: new RegExp(`^${title}`) }).click();
    await expect(sheet).toBeHidden();
    await expect.poll(async () => (await keys(page)).at(-1)).toBe(first);

    const customized = await keys(page);
    await saveLayout(page);

    // Saved: the same layout after a reload.
    await openDashboard(page);
    expect(await keys(page)).toEqual(customized);
    await expect(cell(page, "dashboard:welcome")).toHaveAttribute(
      "data-size",
      "1x1",
    );

    // Reset to default: back to the module defaults, also after a reload.
    await customize(page);
    await page.getByRole("button", { name: "Reset to default" }).click();
    await expect(
      page.getByText("Dashboard reset to the default."),
    ).toBeVisible();
    await expect.poll(() => keys(page)).toEqual(initial);
    await openDashboard(page);
    expect(await keys(page)).toEqual(initial);
    await expect(cell(page, "dashboard:welcome")).toHaveAttribute(
      "data-size",
      "2x1",
    );
  });

  test("Cancel throws the changes away", async ({ page }) => {
    test.setTimeout(120_000);
    await openDashboard(page);
    const initial = await keys(page);

    await customize(page);
    await (
      await widgetMenu(page, "Welcome")
    )
      .getByRole("menuitem", { name: "Remove" })
      .click();
    await expect(cell(page, "dashboard:welcome")).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel" }).click();

    expect(await keys(page)).toEqual(initial);
    await openDashboard(page);
    expect(await keys(page)).toEqual(initial);
  });

  test("/a/dashboard goes to /a", async ({ page }) => {
    await page.goto("/a/dashboard");
    await page.waitForURL((url) => url.pathname === "/a");
    await expect(cell(page, "dashboard:welcome")).toBeVisible({
      timeout: 60_000,
    });
  });
});

/**
 * One layout per workspace, and Preview as member. Staff get the workspace
 * switcher in any account model, so this runs in the `modules` project
 * (Individuals) with a staff member of two workspaces.
 */
test.describe("per workspace", () => {
  test.describe.configure({ mode: "serial", retries: 0 });

  const stamp = `${Date.now()}${Math.random().toString(36).slice(2, 5)}`;
  const email = `e2e+dashboard-staff-${stamp}@example.com`;
  const nameA = `Dash A ${stamp.slice(-6)}`;
  const nameB = `Dash B ${stamp.slice(-6)}`;
  let staffId = "";
  const orgs: string[] = [];

  test.beforeAll(async () => {
    staffId = await createConfirmedUser(email, PASSWORD, "E2E Dashboard Staff");
    await makeStaff(staffId);
    for (const name of [nameA, nameB]) {
      const slug = name.toLowerCase().replace(/\s+/g, "-");
      orgs.push(
        await createWorkspace(name, slug, staffId, [[staffId, "owner"]]),
      );
    }
  });

  test.afterAll(async () => {
    for (const id of orgs) await deleteWorkspace(id);
    if (staffId) await deleteAuthUser(staffId);
  });

  const switcher = (page: Page) =>
    page.getByRole("button", { name: /switch workspace/i });

  /** Staff pick a workspace through the switcher's search (any account model). */
  async function switchTo(page: Page, name: string) {
    const search = page.getByPlaceholder("Search workspaces…");
    await switcher(page).click();
    await search.fill(name);
    const stored = page.waitForResponse(
      (r) => r.url().endsWith("/api/workspaces/view") && r.ok(),
    );
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await expect(switcher(page)).toContainText(name);
    // Picking closes the menu with a fade-out (~150ms). Until it unmounts,
    // Playwright still counts the fading search box as visible, and a click
    // on the switcher lands on the closing menu, which dismisses it again.
    // A production build finishes the switch inside that window, so wait
    // for the menu to be gone before the next step opens it.
    await expect(search).toBeHidden();
    await stored;
    // The switch refreshes the server layout; the grid loads that workspace.
    await page.waitForLoadState("networkidle");
    await expect(cells(page).first()).toBeVisible({ timeout: 30_000 });
  }

  test("each workspace keeps its own layout", async ({ page }) => {
    test.setTimeout(240_000);
    await signInWithPasswordUI(page, email, PASSWORD);
    await page.waitForURL(/\/(admin|cms-setup|a)(?:[/?#]|$)/, {
      timeout: 60_000,
    });
    await openDashboard(page);

    // Workspace A: take Welcome off.
    await switchTo(page, nameA);
    await expect(cell(page, "dashboard:welcome")).toBeVisible();
    await customize(page);
    await (
      await widgetMenu(page, "Welcome")
    )
      .getByRole("menuitem", { name: "Remove" })
      .click();
    await saveLayout(page);
    await expect(cell(page, "dashboard:welcome")).toHaveCount(0);

    // Workspace B still has the default.
    await switchTo(page, nameB);
    await expect(cell(page, "dashboard:welcome")).toBeVisible();

    // Back in A, after a reload: still no Welcome.
    await switchTo(page, nameA);
    await openDashboardWithout(page, "dashboard:welcome");
  });

  test("Preview as member shows the dashboard read-only", async ({ page }) => {
    test.setTimeout(180_000);
    await signInWithPasswordUI(page, email, PASSWORD);
    await page.waitForURL(/\/(admin|cms-setup|a)(?:[/?#]|$)/, {
      timeout: 60_000,
    });
    await page.goto("/a");
    await expect(cells(page).first()).toBeVisible({ timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    await switchTo(page, nameA);
    await expect(page.getByRole("button", { name: "Customize" })).toBeVisible();

    await switcher(page).click();
    await page
      .getByRole("menuitemcheckbox", { name: /Preview as member/ })
      .click();
    await expect(switcher(page)).toContainText("Previewing as a member");
    await page.keyboard.press("Escape");

    await expect(page.getByText("This preview is read-only.")).toBeVisible();
    await expect(cells(page).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Customize" })).toHaveCount(
      0,
    );

    // The preview banner's way out: the staff view, with Customize, again.
    await page.getByRole("button", { name: "Exit preview" }).click();
    await expect(switcher(page)).not.toContainText("Previewing as a member");
    await expect(page.getByRole("button", { name: "Customize" })).toBeVisible();
  });
});

/** Reload /a and wait for the grid, for a layout without `key`. */
async function openDashboardWithout(page: Page, key: string) {
  await page.reload();
  await expect(cells(page).first()).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await expect(cell(page, key)).toHaveCount(0);
}
