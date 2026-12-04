import { expect, test } from "@playwright/test";

/**
 * Public pricing page smoke. Requires the Payload schema + demo seed (which
 * seeds the three default plans) alongside the running web app:
 *   supabase start && pnpm cms:migrate && pnpm cms:seed && pnpm dev:next
 * Assertions stay structural so they don't depend on exact seeded copy.
 */
test.describe("pricing", () => {
  test("renders the seeded plans inside the public chrome", async ({
    page,
  }) => {
    await page.goto("/pricing");
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("heading", { name: /pricing/i })).toBeVisible();

    // Default is monthly: annual is hidden until the toggle flips.
    await expect(page.getByText(/example monthly plan/i)).toBeVisible();
    await expect(page.getByText(/example lifetime plan/i)).toBeVisible();
    await expect(page.getByText(/example annual plan/i)).toHaveCount(0);

    const toggle = page.getByRole("navigation", { name: /billing period/i });
    await expect(toggle).toBeVisible();
    await toggle.getByRole("link", { name: /^annual$/i }).click();

    await expect(page.getByText(/example annual plan/i)).toBeVisible();
    await expect(page.getByText(/example lifetime plan/i)).toBeVisible();
    await expect(page.getByText(/example monthly plan/i)).toHaveCount(0);
  });

  test("the free tier links to sign-up", async ({ page }) => {
    await page.goto("/pricing");
    const getStarted = page.getByRole("link", { name: /get started/i }).first();
    await expect(getStarted).toHaveAttribute("href", /\/sign-up/);
  });
});
