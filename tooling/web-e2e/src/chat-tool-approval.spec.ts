import type { Page } from "@playwright/test";

import { createConfirmedUser, deleteAuthUser } from "./helpers/db";
import { signInWithPasswordUI } from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

/**
 * The web chat's Approve card for a tool another module gives AI Chat
 * (provided tools, `kind: "write"`).
 *
 * No preinstalled module gives chat tools, so under Playwright (PLAYWRIGHT=1,
 * the switch that also swaps in the mock models) chat adds a test-only write
 * tool, `e2e_save_note` (modules/chat/src/server/test-tools.ts), that changes
 * nothing. The mock model calls it for 'save a test note "…"'
 * (modules/chat/src/vendor/lib/ai/models.mock.ts) and repeats its result.
 *
 * Each test signs in its own fresh member.
 */
test.describe.configure({ mode: "default" });

const PASSWORD = "password123";
let userId: string | undefined;

test.beforeEach(async ({ page }) => {
  const email = `e2e+chat-tool-${Date.now()}-${crypto.randomUUID().slice(0, 5)}@example.com`;
  userId = await createConfirmedUser(email, PASSWORD, "E2E Chat Tool");
  await signInWithPasswordUI(page, email, PASSWORD);
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
});

test.afterEach(async () => {
  if (userId) await deleteAuthUser(userId);
  userId = undefined;
});

async function openChat(page: Page) {
  await page.goto("/a/chat");
  await expect(page.getByTestId("multimodal-input")).toBeVisible({
    timeout: 60_000,
  });
  // Hydration before typing (a keypress before React attaches is lost).
  await page.waitForLoadState("networkidle");
}

async function askToSave(page: Page, note: string) {
  const input = page.getByTestId("multimodal-input");
  await input.fill(`Please save a test note "${note}"`);
  await input.press("Enter");
  const card = page.getByTestId("provided-tool-approval").last();
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("e2e_save_note");
  await expect(card.getByRole("button", { name: "Allow" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Deny" })).toBeVisible();
  return card;
}

test("a write tool waits for Allow, then runs and its result is shown", async ({
  page,
}) => {
  await openChat(page);
  const card = await askToSave(page, "Buy milk");

  // Nothing ran yet: no reply text with the tool's result.
  await expect(page.locator("[data-role=assistant]").last()).not.toContainText(
    "Saved the test note",
  );

  await card.getByRole("button", { name: "Allow" }).click();
  await expect(card.getByRole("button", { name: "Allow" })).toHaveCount(0);
  await expect(page.locator("[data-role=assistant]").last()).toContainText(
    "Done. Saved the test note: Buy milk",
    { timeout: 30_000 },
  );
});

test("a write tool the person denies does not run", async ({ page }) => {
  await openChat(page);
  const card = await askToSave(page, "Call the bank");

  await card.getByRole("button", { name: "Deny" }).click();
  await expect(card).toContainText("You declined this change.");
  await expect(card.getByRole("button", { name: "Allow" })).toHaveCount(0);
  await expect(page.locator("[data-role=assistant]").last()).not.toContainText(
    "Saved the test note",
  );
});
