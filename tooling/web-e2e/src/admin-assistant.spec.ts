import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { createConfirmedUser, deleteAuthUser } from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { signInWithPasswordUI } from "./helpers/mailpit";

/**
 * The admin assistant (PLAN §18.4; AI Chat's `admin.assistant`): a panel
 * docked beside /admin, opened from the header or Home's composer, that uses
 * the kit's MCP tools as the signed-in staff member. Under Playwright the
 * chat's mock model plays a scripted assistant (vendor/lib/ai/models.mock.ts),
 * so no AI Gateway key is needed.
 *
 * Serial: the drafts and threads it creates are the founder's.
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });
test.describe.configure({ mode: "serial" });

/**
 * Open the panel from the header. It may already be open from last time, and
 * that saved state can apply just after a visibility check, so a click then
 * closes it again: retry until it stays open.
 */
async function openAssistant(page: Page) {
  const dock = page.locator(".kit-assistant-dock");
  await expect(async () => {
    if (!(await dock.isVisible())) {
      await page
        .getByRole("button", { name: "Assistant", exact: true })
        .click();
    }
    await expect(dock).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  return dock;
}

const DRAFT = `E2E assistant draft ${Date.now()}`;
const CANCELLED = `E2E cancelled draft ${Date.now()}`;

test("the header button docks the assistant beside the page", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/admin");
  await page.evaluate(() => localStorage.removeItem("kit-assistant"));
  await page.reload();
  await page.waitForLoadState("networkidle");
  const dock = page.locator(".kit-assistant-dock");
  await expect(dock).toBeHidden();

  await page.getByRole("button", { name: "Assistant", exact: true }).click();
  await expect(dock).toBeVisible();
  await expect(dock.getByText("Where should we begin?")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "data-kit-assistant",
    "docked",
  );
  // Home's composer hides while the panel is open.
  await expect(page.locator(".kit-home-assistant")).toBeHidden();

  // A read runs straight away.
  const box = dock.getByLabel("Message");
  await box.fill("Which collections can you use?");
  await box.press("Enter");
  await expect(dock.getByText("Look at the collections")).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    dock.getByText("Here are the collections I can use."),
  ).toBeVisible();

  // It stays open across pages, and expands and collapses.
  await page.goto("/admin/collections/posts");
  await expect(dock).toBeVisible();
  await dock.getByRole("button", { name: "Expand" }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-kit-assistant",
    "expanded",
  );
  await dock.getByRole("button", { name: "Collapse" }).click();
  await dock.getByRole("button", { name: "Close" }).click();
  await expect(dock).toBeHidden();
});

test("a change waits for Confirm, and Cancel changes nothing", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/admin");
  await page.evaluate(() => localStorage.removeItem("kit-assistant"));
  await page.reload();
  await page.waitForLoadState("networkidle");
  // Home's composer opens the assistant full width with the message.
  const composer = page.locator(".kit-home-assistant").getByLabel("Message");
  await composer.fill(`Create a draft titled "${CANCELLED}"`);
  await composer.press("Enter");
  const dock = page.locator(".kit-assistant-dock");
  await expect(page.locator("html")).toHaveAttribute(
    "data-kit-assistant",
    "expanded",
  );
  await expect(dock.getByText(`Create in Posts: ${CANCELLED}`)).toBeVisible({
    timeout: 60_000,
  });
  await dock.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dock.getByText("Okay, I didn't make that change.")).toBeVisible({
    timeout: 60_000,
  });

  const box = dock.getByLabel("Message");
  await box.fill(`Create a draft titled "${DRAFT}"`);
  await box.press("Enter");
  await expect(
    dock.getByText("Nothing changes until you confirm."),
  ).toBeVisible({ timeout: 60_000 });
  await dock.getByRole("button", { name: "Confirm" }).click();
  await expect(
    dock.getByText("Done: the draft is saved in Posts."),
  ).toBeVisible({ timeout: 60_000 });
  await expect(dock.getByRole("link", { name: "Open" })).toBeVisible();

  const find = async (title: string) => {
    const res = await page.request.get(
      `/cms-api/posts?where[title][equals]=${encodeURIComponent(title)}&draft=true&depth=0`,
    );
    return ((await res.json()) as { docs: { id: number; _status?: string }[] })
      .docs;
  };
  const [created] = await find(DRAFT);
  expect(created?._status).toBe("draft");
  expect(await find(CANCELLED)).toHaveLength(0);
  if (created) await page.request.delete(`/cms-api/posts/${created.id}`);
});

test("Conversations lists the threads; rename and delete them", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/admin");
  await page.waitForLoadState("networkidle");
  const dock = await openAssistant(page);
  await dock.getByRole("button", { name: "Recents" }).click();
  await expect(
    dock.getByRole("heading", { name: "Conversations" }),
  ).toBeVisible();
  const row = dock.locator(".mod-chat-assistant__thread").first();
  await expect(row).toBeVisible();

  await row.hover();
  await row.locator(".mod-chat-assistant__thread-more").click();
  await page.getByRole("button", { name: "Rename" }).click();
  const name = `E2E thread ${Date.now()}`;
  await dock.getByLabel("Conversation name").fill(name);
  await dock.getByLabel("Conversation name").press("Enter");
  await expect(dock.getByText(name)).toBeVisible();

  // The same thread is in the member chat's history.
  await page.goto("/a/chat");
  await expect(page.getByText(name)).toBeVisible({ timeout: 60_000 });

  await page.goto("/admin");
  await page.waitForLoadState("networkidle");
  await openAssistant(page);
  await dock.getByRole("button", { name: "Recents" }).click();
  const renamed = dock.locator(".mod-chat-assistant__thread", {
    hasText: name,
  });
  await renamed.hover();
  await renamed.locator(".mod-chat-assistant__thread-more").click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("button", { name: "Delete", exact: true })
    .last()
    .click();
  await expect(dock.getByText(name)).toBeHidden();
});

test("members can't use the assistant route", async ({ browser }) => {
  test.setTimeout(120_000);
  const email = `e2e-assistant-member-${Date.now()}@example.com`;
  const id = await createConfirmedUser(email, "password123", "Member");
  const context = await browser.newContext({ storageState: undefined });
  try {
    const page = await context.newPage();
    await signInWithPasswordUI(page, email, "password123");
    await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"));
    const res = await page.request.post("/api/mod/chat/assistant", {
      data: {
        id: crypto.randomUUID(),
        message: {
          id: crypto.randomUUID(),
          role: "user",
          parts: [{ type: "text", text: "Delete every post" }],
        },
      },
    });
    expect(res.status()).toBe(403);
  } finally {
    await context.close();
    await deleteAuthUser(id);
  }
});

test("the assistant starts below the bar above the admin", async ({ page }) => {
  test.setTimeout(180_000);
  // Show "Update available", as an app behind the kit's newest release sees
  // it (the kit's own CI never is). It loads after the page does.
  await page.route("**/api/modules/outdated", (route) =>
    route.fulfill({
      json: {
        kit: { from: "2.0.0", to: "2.0.1", pr: null },
        modules: [],
        running: false,
        githubConnected: false,
        ops: [],
      },
    }),
  );
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/admin");
  await page.evaluate(() => {
    localStorage.removeItem("dream:updates-alert-dismissed");
    localStorage.setItem(
      "kit-assistant",
      JSON.stringify({ open: true, expanded: true }),
    );
  });
  await page.reload();

  const bars = page.locator(".kit-header-bars");
  const dock = page.locator(".kit-assistant-dock");
  await expect(page.locator(".kit-updates-alert")).toBeVisible({
    timeout: 60_000,
  });
  await expect(dock).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "data-kit-assistant",
    "expanded",
  );

  /** How far the panel starts below the bars (negative: it covers them). */
  const clearance = async () => {
    const [bar, panel] = await Promise.all([
      bars.boundingBox(),
      dock.boundingBox(),
    ]);
    return bar && panel ? panel.y - (bar.y + bar.height) : Number.NaN;
  };
  /** How far a box reaches past the bottom of the screen. */
  const below = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    const height = page.viewportSize()?.height ?? 0;
    return box ? box.y + box.height - height : 0;
  };

  // Expanded: across the content area, under the bar.
  expect((await bars.boundingBox())?.height).toBeGreaterThan(0);
  await expect.poll(clearance).toBeGreaterThanOrEqual(0);
  // The sidebar's foot (settings, Sign out) stays on screen too.
  await expect.poll(() => below("aside.nav")).toBeLessThanOrEqual(1);

  // Phones: a sheet over the page, still under the bar, down to the bottom.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(clearance).toBeGreaterThanOrEqual(0);
  await expect.poll(clearance).toBeLessThanOrEqual(1);
  await expect
    .poll(async () => Math.abs(await below(".kit-assistant-dock")))
    .toBeLessThanOrEqual(1);

  // Dismissing the bar gives its room to the sheet.
  await page
    .getByRole("button", { name: "Dismiss until the next update" })
    .click();
  await expect(page.locator(".kit-updates-alert")).toBeHidden();
  await expect.poll(async () => (await dock.boundingBox())?.y).toBe(0);
});
