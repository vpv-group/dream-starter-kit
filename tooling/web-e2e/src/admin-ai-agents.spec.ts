import type { APIRequestContext } from "@playwright/test";

import {
  countMcpUnrevokedTokens,
  createConfirmedUser,
  deleteAuthUser,
  deleteMcpClient,
  fetchMcpTokenRevokedAt,
  insertMcpConnection,
  insertMcpRefreshToken,
} from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { expect, test } from "./helpers/test";

/**
 * Channels → AI Agents (docs/design/admin-navigation/PLAN.md §11.25). The
 * MCP server is on by default (its signing secret is provisioned in Vault
 * when MCP_JWT_SECRET is unset), so the page shows the server's address and
 * the connected clients, and Revoke ends a client's refresh tokens: for one
 * person, or for everyone who connected the client. Acts as the founder (an
 * admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

test("AI Agents is on by default and linked from the sidebar", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const res = await page.goto("/admin/ai-agents", { timeout: 90_000 });
  expect(res?.status()).toBe(200);
  await expect(page.locator(".kit-ai-agents__copy code")).toContainText("/mcp");
  await expect(page.locator("#nav-ai-agents")).toHaveCount(1);
});

test("AI Agents lists a connected client, and Revoke ends it", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const me = (await (await page.request.get("/cms-api/users/me")).json()) as {
    user: { supabaseUserId: string };
  };
  const name = `E2E Agent ${Date.now()}`;
  const clientId = await insertMcpConnection(name, me.user.supabaseUserId);

  try {
    await page.goto("/admin/ai-agents", {
      waitUntil: "networkidle",
      timeout: 90_000,
    });
    await expect(
      page.getByRole("heading", { name: "AI Agents" }),
    ).toBeVisible();
    await expect(page.locator(".kit-ai-agents__copy code")).toContainText(
      "/mcp",
    );
    const row = page.locator("tbody tr", { hasText: name });
    await expect(row).toBeVisible({ timeout: 30_000 });

    await row.getByRole("button", { name: "Revoke" }).click();
    const modal = page.locator(".confirmation-modal");
    await expect(modal).toContainText(`Revoke ${name}?`);
    await modal.getByRole("button", { name: "Revoke" }).click();
    await expect(page.locator(".payload-toast-container")).toContainText(
      "can no longer sign in",
      { timeout: 30_000 },
    );
    await expect(row).toHaveCount(0, { timeout: 30_000 });
    expect(await fetchMcpTokenRevokedAt(clientId)).toBeTruthy();
  } finally {
    await deleteMcpClient(clientId);
  }
});

/** A client's refresh with the token it holds (`/oauth/token`). */
async function refresh(
  request: APIRequestContext,
  clientId: string,
  refreshToken: string,
) {
  return request.post("/oauth/token", {
    form: {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
    },
  });
}

test("after Revoke the client's next refresh fails; other clients carry on", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const me = (await (await page.request.get("/cms-api/users/me")).json()) as {
    user: { supabaseUserId: string };
  };
  const stamp = Date.now();
  const name = `E2E Revoked ${stamp}`;
  const clientId = await insertMcpConnection(name, me.user.supabaseUserId);
  const otherId = await insertMcpConnection(
    `E2E Kept ${stamp}`,
    me.user.supabaseUserId,
  );

  try {
    const token = await insertMcpRefreshToken(clientId, me.user.supabaseUserId);
    const kept = await insertMcpRefreshToken(otherId, me.user.supabaseUserId);

    await page.goto("/admin/ai-agents", {
      waitUntil: "networkidle",
      timeout: 90_000,
    });
    const row = page.locator("tbody tr", { hasText: name });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByRole("button", { name: "Revoke" }).click();
    const modal = page.locator(".confirmation-modal");
    await modal.getByRole("button", { name: "Revoke" }).click();
    await expect(row).toHaveCount(0, { timeout: 30_000 });

    const refused = await refresh(page.request, clientId, token);
    expect(refused.status()).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toBe(
      "invalid_grant",
    );
    // The client that wasn't revoked still refreshes.
    const ok = await refresh(page.request, otherId, kept);
    expect(ok.ok(), await ok.text()).toBeTruthy();
  } finally {
    await deleteMcpClient(clientId);
    await deleteMcpClient(otherId);
  }
});

test("Revoke can end a client for everyone who connected it", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const me = (await (await page.request.get("/cms-api/users/me")).json()) as {
    user: { supabaseUserId: string };
  };
  const stamp = Date.now();
  const name = `E2E Shared ${stamp}`;
  const otherUser = await createConfirmedUser(
    `ai-agents-${stamp}@example.com`,
    "Agents-e2e-1!",
    "Second Person",
  );
  const clientId = await insertMcpConnection(name, me.user.supabaseUserId);

  try {
    const second = await insertMcpRefreshToken(clientId, otherUser);
    expect(await countMcpUnrevokedTokens(clientId)).toBe(2);

    await page.goto("/admin/ai-agents", {
      waitUntil: "networkidle",
      timeout: 90_000,
    });
    const rows = page.locator("tbody tr", { hasText: name });
    await expect(rows).toHaveCount(2, { timeout: 30_000 });

    await rows.first().getByRole("button", { name: "Revoke" }).click();
    const modal = page.locator(".confirmation-modal");
    await modal
      .getByText("Also revoke it for the 1 other person who connected it")
      .click();
    await modal.getByRole("button", { name: "Revoke for Everyone" }).click();
    await expect(page.locator(".payload-toast-container")).toContainText(
      "can no longer sign in as anyone who connected it",
      { timeout: 30_000 },
    );
    await expect(rows).toHaveCount(0, { timeout: 30_000 });
    expect(await countMcpUnrevokedTokens(clientId)).toBe(0);

    const refused = await refresh(page.request, clientId, second);
    expect(refused.status()).toBe(400);
  } finally {
    await deleteMcpClient(clientId);
    await deleteAuthUser(otherUser);
  }
});
