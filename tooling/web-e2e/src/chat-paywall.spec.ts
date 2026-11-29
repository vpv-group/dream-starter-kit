import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import {
  createConfirmedUser,
  deleteAuthUser,
  fetchChatPaywallEvents,
  grantActiveSubscription,
} from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { signInWithPasswordUI } from "./helpers/mailpit";

/**
 * The chat's knowledge index and paywall (Modules → AI Chat → Knowledge /
 * Paywall). The E2E server runs with PLAYWRIGHT=1, so the chat answers with
 * its mock models: embeddings are a deterministic bag of words, and the mock
 * reply lists the sources and unlock links the prompt gave it
 * (modules/chat/src/vendor/lib/ai/models.mock.ts).
 *
 * Changes site-wide chat settings, so it runs in its own project after the
 * main suite (playwright.config.ts) and restores them at the end.
 */
test.describe.configure({ mode: "serial" });

const PASSWORD = "password123";
const stamp = Date.now();
const FREE_SLUG = `zephyr-guide-${stamp}`;
const PREMIUM_SLUG = `zephyr-masterclass-${stamp}`;

interface ChatGroup extends Record<string, unknown> {
  paywall: Record<string, unknown>;
}

let staff: APIRequestContext;
let moduleId: string | number;
let original: ChatGroup;
const postIds: (string | number)[] = [];
const userIds: string[] = [];

const lexical = (text: string) => ({
  root: {
    type: "root",
    format: "",
    indent: 0,
    version: 1,
    direction: "ltr",
    children: [
      {
        type: "paragraph",
        format: "",
        indent: 0,
        version: 1,
        direction: "ltr",
        textFormat: 0,
        children: [
          {
            type: "text",
            text,
            format: 0,
            mode: "normal",
            style: "",
            detail: 0,
            version: 1,
          },
        ],
      },
    ],
  },
});

async function setChatSettings(changes: Partial<ChatGroup>) {
  const res = await staff.patch(`/cms-api/kit-modules/${moduleId}`, {
    data: {
      mod_chat: {
        ...original,
        knowledgeEnabled: true,
        knowledgeSources: [
          { collection: "posts", label: "Posts", urlPattern: "/posts/{slug}" },
        ],
        ...changes,
        paywall: { ...original.paywall, ...changes.paywall },
      },
    },
  });
  expect(res.status()).toBe(200);
}

async function newMember(
  browser: Browser,
): Promise<{ page: Page; id: string }> {
  const email = `e2e+chat-paywall-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const id = await createConfirmedUser(email, PASSWORD, "E2E Paywall");
  userIds.push(id);
  const page = await (await browser.newContext()).newPage();
  await signInWithPasswordUI(page, email, PASSWORD);
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
  return { page, id };
}

async function openChat(page: Page) {
  await page.goto("/a/chat");
  await expect(page.getByTestId("multimodal-input")).toBeVisible({
    timeout: 60_000,
  });
  await page.waitForLoadState("networkidle");
}

async function send(page: Page, text: string) {
  const input = page.getByTestId("multimodal-input");
  await input.fill(text);
  await input.press("Enter");
}

test.beforeAll(async ({ playwright, baseURL }) => {
  staff = await playwright.request.newContext({
    baseURL,
    storageState: FOUNDER_STORAGE_STATE,
  });
  const found = await staff.get(
    "/cms-api/kit-modules?where[slug][equals]=chat&depth=0",
  );
  expect(found.ok()).toBe(true);
  const doc = (
    (await found.json()) as { docs: { id: string; mod_chat: ChatGroup }[] }
  ).docs[0];
  if (!doc) throw new Error("chat module row not found");
  moduleId = doc.id;
  original = doc.mod_chat;

  for (const [title, slug, accessLevel, text] of [
    [
      "Zephyr starter guide",
      FREE_SLUG,
      "public",
      "To calibrate the Zephyr dial, turn it clockwise until the green light blinks twice.",
    ],
    [
      "Zephyr calibration masterclass",
      PREMIUM_SLUG,
      "premium",
      "Advanced Zephyr dial calibration: set the golden ratio offset to 1.618 and recalibrate the dial weekly.",
    ],
  ] as const) {
    const res = await staff.post("/cms-api/posts", {
      data: {
        title,
        slug,
        accessLevel,
        body: lexical(text),
        _status: "published",
      },
    });
    expect(res.status()).toBe(201);
    postIds.push(((await res.json()) as { doc: { id: string } }).doc.id);
  }

  await setChatSettings({
    paywall: {
      softEnabled: true,
      gatedAnswer: "summary",
      meteredEnabled: true,
      meteredLimit: 2,
      meteredPeriod: "month",
      hardEnabled: false,
    },
  });
  const indexed = await staff.post("/api/mod/chat/admin/knowledge/reindex", {
    data: { full: false },
  });
  expect(indexed.ok()).toBe(true);
  expect(
    ((await indexed.json()) as { indexed: number }).indexed,
  ).toBeGreaterThanOrEqual(2);
});

test.afterAll(async () => {
  // Setup can fail before the staff client exists.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (!staff) return;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (original) {
    await staff.patch(`/cms-api/kit-modules/${moduleId}`, {
      data: { mod_chat: original },
    });
  }
  for (const id of postIds) await staff.delete(`/cms-api/posts/${id}`);
  // Drop the test posts from the index too.
  await staff.post("/api/mod/chat/admin/knowledge/reindex", { data: {} });
  for (const id of userIds) await deleteAuthUser(id);
  await staff.dispose();
});

test("free content is cited, premium content is offered to unlock, and the meter stops the third message", async ({
  browser,
}) => {
  const { page, id } = await newMember(browser);
  await openChat(page);
  await expect(page.getByTestId("chat-free-messages")).toContainText(
    "2 free messages left this month",
  );

  await send(page, "How do I calibrate the Zephyr dial?");
  const reply = page.locator("[data-role=assistant]").last();
  await expect(reply).toContainText("Sources: Zephyr starter guide", {
    timeout: 30_000,
  });
  await expect(reply).toContainText("Unlock “Zephyr calibration masterclass”");
  // The locked post is never given as a source.
  await expect(reply.locator("p", { hasText: "Sources:" })).not.toContainText(
    "masterclass",
  );

  // The source opens the post at the matched passage.
  const [source] = await Promise.all([
    page.waitForEvent("popup"),
    reply.getByText("Zephyr starter guide").click(),
  ]);
  expect(source.url()).toContain(`/posts/${FREE_SLUG}#:~:text=`);
  await source.close();

  await expect(page.getByTestId("chat-free-messages")).toContainText(
    "1 free message left",
  );
  await send(page, "Thanks!");
  await expect(page.getByTestId("chat-paywall")).toBeVisible({
    timeout: 30_000,
  });

  // The server refuses another message (402), not just the UI.
  const refused = await page.evaluate(async () => {
    const res = await fetch("/api/mod/chat/stream", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        message: {
          id: crypto.randomUUID(),
          role: "user",
          parts: [{ type: "text", text: "one more" }],
        },
      }),
    });
    return res.status;
  });
  expect(refused).toBe(402);

  await page.getByTestId("chat-paywall-cta").click();
  await expect(page).toHaveURL(/\/pricing/);

  await expect
    .poll(async () => fetchChatPaywallEvents(id))
    .toEqual(
      expect.arrayContaining(["gated_answer", "blocked_metered", "cta_click"]),
    );

  // The premium post's page doesn't reveal the locked text.
  await page.goto(`/posts/${PREMIUM_SLUG}`);
  await expect(page.locator("body")).not.toContainText("golden ratio offset");
});

test("a member who subscribes after hitting the paywall chats freely and counts as a conversion", async ({
  browser,
}) => {
  const { page, id } = await newMember(browser);
  await openChat(page);
  await send(page, "How do I calibrate the Zephyr dial?");
  await expect(page.locator("[data-role=assistant]").last()).toContainText(
    "Unlock",
    { timeout: 30_000 },
  );

  await grantActiveSubscription(id);
  await page.reload();
  await expect(page.getByTestId("multimodal-input")).toBeVisible();
  // No meter for paid members.
  await expect(page.getByTestId("chat-free-messages")).toHaveCount(0);

  await send(page, "Tell me about the Zephyr calibration masterclass");
  const reply = page.locator("[data-role=assistant]").last();
  // Paid: the premium post is now a source, not a locked item.
  await expect(reply).toContainText("Zephyr calibration masterclass", {
    timeout: 30_000,
  });
  await expect(reply).not.toContainText("Unlock");
  await expect
    .poll(async () => fetchChatPaywallEvents(id))
    .toContain("converted");
});

test("the hard paywall shows the upgrade card before any message", async ({
  browser,
}) => {
  await setChatSettings({
    paywall: {
      hardEnabled: true,
      hardRequires: "premium",
      meteredEnabled: false,
    },
  });
  const { page } = await newMember(browser);
  await page.goto("/a/chat");
  await expect(page.getByTestId("chat-paywall")).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId("multimodal-input")).toHaveCount(0);
});
