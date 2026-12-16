import type { Page } from "@playwright/test";

import { createConfirmedUser, deleteAuthUser } from "./helpers/db";
import { signInWithPasswordUI } from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

/**
 * The AI chat at /a/chat (modules/chat, the vendored vercel/ai-chatbot UI).
 *
 * The E2E server runs with PLAYWRIGHT=1, so the chat answers with upstream's
 * mock models (modules/chat/src/vendor/lib/ai/models.mock.ts): canned replies
 * streamed word by word, and "Test Conversation" as every title. No AI
 * Gateway key is needed and nothing is billed.
 *
 * Each test signs in its own fresh member, so the history starts empty.
 */
test.describe.configure({ mode: "default" });

const PASSWORD = "password123";
let userId: string | undefined;

test.beforeEach(async ({ page }) => {
  const email = `e2e+chat-${Date.now()}-${crypto.randomUUID().slice(0, 5)}@example.com`;
  userId = await createConfirmedUser(email, PASSWORD, "E2E Chat");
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

async function send(page: Page, text: string) {
  const input = page.getByTestId("multimodal-input");
  await input.fill(text);
  await input.press("Enter");
}

const assistantMessages = (page: Page) => page.locator("[data-role=assistant]");

test("a message streams a reply, names the thread and survives a reload", async ({
  page,
}) => {
  await openChat(page);

  await send(page, "Hello there!");
  await expect(assistantMessages(page).last()).toContainText(
    "Hello! How can I help you today?",
    { timeout: 30_000 },
  );
  await expect(page).toHaveURL(/\/a\/chat\/[0-9a-f-]{36}$/);
  // The title model names the thread in the history list.
  await expect(page.getByText("Test Conversation").first()).toBeVisible({
    timeout: 15_000,
  });

  await send(page, "What is the weather in San Francisco?");
  await expect(assistantMessages(page).last()).toContainText("sunny and 72°F", {
    timeout: 30_000,
  });

  await page.reload();
  await expect(page.getByTestId("multimodal-input")).toBeVisible();
  await expect(page.locator("[data-role=user]")).toHaveCount(2);
  await expect(assistantMessages(page)).toHaveCount(2);
});

test("a thread can be deleted from the history", async ({ page }) => {
  await openChat(page);
  await send(page, "Hello there!");
  await expect(assistantMessages(page).last()).toContainText("Hello!", {
    timeout: 30_000,
  });

  const row = page.getByText("Test Conversation").first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.hover();
  await row
    .locator("xpath=ancestor::*[.//button][1]")
    .locator("button")
    .last()
    .click();
  await page.getByRole("menuitem", { name: /delete/i }).click();
  await page
    .getByRole("button", { name: /continue|delete/i })
    .last()
    .click();

  await expect(page.getByText("Test Conversation")).toHaveCount(0);
  await expect(page).toHaveURL(/\/a\/chat$/);
});

test("the old link route no longer links a chat without a code", async ({
  page,
}) => {
  // It used to link any phone number to the caller, with no proof, and move
  // that number's past chats into their account.
  const res = await page.request.post("/api/mod/chat/channels/link", {
    data: { channel: "sms-sendblue", contactKey: "+15550009999" },
  });
  expect(res.status()).toBe(410);
  expect(((await res.json()) as { error: string }).error).toContain(
    "/channels/link/code",
  );
});
