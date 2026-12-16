import {
  createConfirmedUser,
  deleteAuthUser,
  FOUNDER_STORAGE_STATE,
  signInWithPasswordUI,
} from "./helpers";
import { expect, test } from "./helpers/test";

/**
 * Provided grants (docs/BILLING.md §10): a no-charge grant whose note starts
 * "Provided by <name>: " shows on the person's /billing as included with that
 * provider's plan, with no invoices, and staff find it in "Granted plans"
 * filtered by provider. The grant is written through the service role, the
 * way a module calling `grantPlan()` would.
 */

const STAMP = Date.now();
const PASSWORD = "Provided-e2e-1!";
const EMAIL = `provided-${STAMP}@example.com`;
const PROVIDER = `Acme Partner ${STAMP}`;
const PLAN = "E2E Provided Plan";
const PRODUCT = `manual:plan:e2e-provided-${STAMP}`;
const PRICE = `manual:price:e2e-provided-${STAMP}`;
const GRANT = `manual:e2e-provided-${STAMP}`;

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";

let userId = "";

function headers(): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "content-type": "application/json",
    Prefer: "resolution=merge-duplicates",
  };
}

async function insert(table: string, row: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
}

async function remove(table: string, id: string) {
  await fetch(
    `${SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`,
    { method: "DELETE", headers: headers() },
  );
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  userId = await createConfirmedUser(EMAIL, PASSWORD, "Provided Person");
  const ends = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
  await insert("mod_billing_products", {
    id: PRODUCT,
    provider: "manual",
    name: PLAN,
    active: true,
  });
  await insert("mod_billing_prices", {
    id: PRICE,
    provider: "manual",
    product_id: PRODUCT,
    active: true,
    unit_amount: 0,
    currency: "usd",
    type: "one_time",
  });
  await insert("mod_billing_subscriptions", {
    id: GRANT,
    provider: "manual",
    user_id: userId,
    price_id: PRICE,
    status: "active",
    quantity: 1,
    current_period_end: ends,
    kind: "subscription",
    entitlement: "premium",
    store: "promotional",
    note: `Provided by ${PROVIDER}: project-1`,
  });
});

test.afterAll(async () => {
  await remove("mod_billing_subscriptions", GRANT);
  await remove("mod_billing_prices", PRICE);
  await remove("mod_billing_products", PRODUCT);
  if (userId) await deleteAuthUser(userId);
});

test("the person sees the plan as included with the provider's plan", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await signInWithPasswordUI(page, EMAIL, PASSWORD);
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), {
    timeout: 60_000,
  });
  await page.goto("/billing");
  await expect(
    page.getByText(`${PLAN}: included with your ${PROVIDER} plan`),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^Until /)).toBeVisible();
  await expect(page.getByText("Invoices", { exact: true })).toHaveCount(0);
});

test.describe("as staff", () => {
  test.use({ storageState: FOUNDER_STORAGE_STATE });

  test("finds the grant under Granted plans, filtered by provider", async ({
    page,
  }) => {
    await page.goto("/billing");
    await expect(page.getByText("Granted plans")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("combobox", { name: "Provided by" }).click();
    await page
      .getByRole("option", { name: new RegExp(`Provided by ${PROVIDER}`) })
      .click();
    await expect(page.getByText(EMAIL)).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(`Provided by ${PROVIDER}`, { exact: true }).last(),
    ).toBeVisible();
  });
});
