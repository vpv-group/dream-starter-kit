import { expect, test } from "@playwright/test";

import {
  deleteMcpClient,
  fetchMcpTokenRevokedAt,
  insertMcpConnection,
} from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Channels → AI Agents (docs/design/admin-navigation/PLAN.md §11.25). With
 * no MCP signing secret the page and its sidebar link don't exist; with one,
 * it shows the server's address and the connected clients, and Revoke ends a
 * client's refresh tokens. Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

/** The MCP server answers its discovery document only once it is set up. */
async function mcpConfigured(
  request: import("@playwright/test").APIRequestContext,
) {
  const res = await request.get("/.well-known/oauth-authorization-server");
  return res.ok();
}

test("without MCP set up, AI Agents doesn't exist", async ({
  page,
  request,
}) => {
  test.skip(await mcpConfigured(request), "MCP is set up on this server");
  test.setTimeout(120_000);
  const res = await page.goto("/admin/ai-agents", { timeout: 90_000 });
  expect(res?.status()).toBe(404);
  await page.goto("/admin", { waitUntil: "networkidle", timeout: 90_000 });
  await expect(page.locator("#nav-ai-agents")).toHaveCount(0);
});

test("AI Agents lists a connected client, and Revoke ends it", async ({
  page,
  request,
}) => {
  test.skip(!(await mcpConfigured(request)), "MCP_JWT_SECRET is not set");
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
