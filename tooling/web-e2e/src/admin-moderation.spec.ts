import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Moderation in /admin (docs/design/admin-navigation/PLAN.md §11.11):
 * Resolve / Dismiss on a report, ⋯ Remove Content and Suspend User behind
 * confirmations, and Approve / Hide on comments, one from its page or many
 * from the list's ⋯ menu. Acts as the founder (an admin); the member, the
 * comments and the reports are made through the CMS API first.
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

async function json<T>(
  res: Awaited<ReturnType<APIRequestContext["get"]>>,
): Promise<T> {
  const text = await res.text();
  if (!res.ok()) throw new Error(`${res.status()} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

interface Doc {
  id: number | string;
}

/** A member, a commentable post, and helpers to add comments and reports. */
async function fixtures(request: APIRequestContext) {
  const posts = await json<{ docs: Doc[] }>(
    await request.get("/cms-api/posts?limit=1&depth=0"),
  );
  const post = posts.docs[0];
  if (!post) throw new Error("the seed has no posts");
  await json(
    await request.patch(`/cms-api/posts/${post.id}`, {
      data: { commentsEnabled: true },
    }),
  );
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
  const member = await json<{ doc: Doc }>(
    await request.post("/cms-api/users", {
      data: {
        email: `e2e-moderated-${stamp}@test.local`,
        displayName: `Moderated ${stamp}`,
        roles: ["member"],
      },
    }),
  );
  const me = await json<{ user: Doc }>(await request.get("/cms-api/users/me"));

  const comment = async (body: string, status = "approved") =>
    (
      await json<{ doc: Doc }>(
        await request.post("/cms-api/comments", {
          data: {
            author: member.doc.id,
            target: { relationTo: "posts", value: post.id },
            body,
            status,
          },
        }),
      )
    ).doc;
  const report = async (commentId: Doc["id"]) =>
    (
      await json<{ doc: Doc }>(
        await request.post("/cms-api/reports", {
          data: {
            reporter: me.user.id,
            target: { relationTo: "comments", value: commentId },
            reason: "spam",
          },
        }),
      )
    ).doc;
  return { memberId: member.doc.id, comment, report, stamp };
}

async function openDoc(page: Page, path: string) {
  await page.goto(`/admin/collections/${path}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
}

const toast = (page: Page, text: string) =>
  expect(page.locator(".payload-toast-container")).toContainText(text, {
    timeout: 30_000,
  });

test("Resolve sets a report's status; the side panel shows the content", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const { comment, report, stamp } = await fixtures(page.request);
  const reported = await comment(`Spam ${stamp} at spam.example`);
  const doc = await report(reported.id);

  await openDoc(page, `reports/${doc.id}`);
  const panel = page.locator(".kit-report-target");
  await expect(panel).toContainText(`Spam ${stamp} at spam.example`, {
    timeout: 30_000,
  });
  // The author's display name, or their email's first part when the invite
  // mirror hasn't kept the name: either way it carries the stamp.
  await expect(panel).toContainText(new RegExp(`By .*${stamp}`, "i"));

  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await toast(page, "Report resolved.");
  // The buttons only show on an open report; status now says so.
  await expect(
    page.getByRole("button", { name: "Resolve", exact: true }),
  ).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("#field-status")).toContainText("Actioned");
});

test("⋯ Remove Content trashes the comment; Suspend User suspends its author", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const { comment, report, memberId, stamp } = await fixtures(page.request);
  const first = await report((await comment(`Rude ${stamp}`)).id);
  const second = await report((await comment(`Rude again ${stamp}`)).id);

  await openDoc(page, `reports/${first.id}`);
  await expect(page.locator(".kit-report-target")).toContainText(
    `Rude ${stamp}`,
    { timeout: 30_000 },
  );
  await page.locator(".doc-controls__popup .popup-button").click();
  await page.getByRole("button", { name: "Remove Content" }).click();
  const remove = page.locator(".confirmation-modal");
  await expect(remove).toContainText(`Rude ${stamp}`);
  await remove.getByRole("button", { name: "Remove Content" }).click();
  await toast(page, "The comment was moved to the Trash.");
  await expect(page.locator(".kit-report-target")).toContainText("In Trash", {
    timeout: 30_000,
  });

  await openDoc(page, `reports/${second.id}`);
  await expect(page.locator(".kit-report-target")).toContainText(
    `Rude again ${stamp}`,
    { timeout: 30_000 },
  );
  await page.locator(".doc-controls__popup .popup-button").click();
  await page.getByRole("button", { name: "Suspend User" }).click();
  const suspend = page.locator(".confirmation-modal");
  await expect(suspend.getByRole("heading")).toContainText(
    new RegExp(`^Suspend .*${stamp}\\?$`, "i"),
  );
  await suspend.getByRole("button", { name: "Suspend User" }).click();
  await toast(page, "The comment's author was suspended.");

  const user = await json<{ memberStatus?: string }>(
    await page.request.get(`/cms-api/users/${memberId}?depth=0`),
  );
  expect(user.memberStatus).toBe("suspended");
});

test("comments: Approve from the page, Hide Selected from the list", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const { comment, stamp } = await fixtures(page.request);
  const pending = await comment(`Waiting ${stamp}`, "pending");
  await comment(`Hide me ${stamp}`);

  await openDoc(page, `comments/${pending.id}`);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await toast(page, "Comment approved.");
  await expect(
    page.getByRole("button", { name: "Approve", exact: true }),
  ).toHaveCount(0, { timeout: 30_000 });

  await page.goto(
    `/admin/collections/comments?search=${encodeURIComponent(`Hide me ${stamp}`)}`,
    { waitUntil: "networkidle", timeout: 90_000 },
  );
  const row = page.locator("tbody tr", { hasText: `Hide me ${stamp}` });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.locator('input[type="checkbox"]').check();
  await page.locator(".list-controls__popup .popup-button").click();
  await page.getByRole("button", { name: "Hide Selected" }).click();
  const modal = page.locator(".confirmation-modal");
  await expect(modal).toContainText("Hide comment?");
  await modal.getByRole("button", { name: "Hide", exact: true }).click();
  await toast(page, "Comment hidden.");
  await expect(row).toContainText("Hidden", { timeout: 30_000 });
});
