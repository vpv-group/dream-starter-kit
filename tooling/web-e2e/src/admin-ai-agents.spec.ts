import {
  deleteMcpClient,
  fetchMcpTokenRevokedAt,
  insertMcpConnection,
} from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { expect, test } from "./helpers/test";

/**
 * Channels → AI Agents (docs/design/admin-navigation/PLAN.md §11.25). The
 * MCP server is on by default (its signing secret is provisioned in Vault
 * when MCP_JWT_SECRET is unset), so the page shows the server's address and
 * the connected clients, and Revoke ends a client's refresh tokens. Acts as
 * the founder (an admin).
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
