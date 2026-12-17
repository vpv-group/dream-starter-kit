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
 *
 * An account that also pays for a plan keeps that plan's change/cancel
 * action and its Invoices card, even when the grant is the row shown first.
 */

const STAMP = Date.now();
const PASSWORD = "Provided-e2e-1!";
const EMAIL = `provided-${STAMP}@example.com`;
const PROVIDER = `Acme Partner ${STAMP}`;
const PLAN = "E2E Provided Plan";
const PRODUCT = `manual:plan:e2e-provided-${STAMP}`;
const PRICE = `manual:price:e2e-provided-${STAMP}`;
const GRANT = `manual:e2e-provided-${STAMP}`;

// A second person: an open-ended provided grant (it sorts first) next to a
// plan they pay for.
const BOTH_EMAIL = `provided-both-${STAMP}@example.com`;
const BOTH_GRANT = `manual:e2e-provided-both-${STAMP}`;
const PAID_PLAN = "E2E Paid Plan";
const PAID_PRODUCT = `prod_e2e_provided_${STAMP}`;
const PAID_PRICE = `price_e2e_provided_${STAMP}`;
const PAID_SUB = `sub_e2e_provided_${STAMP}`;

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";

let userId = "";
let bothUserId = "";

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

  bothUserId = await createConfirmedUser(BOTH_EMAIL, PASSWORD, "Both Person");
  await insert("mod_billing_products", {
    id: PAID_PRODUCT,
    provider: "stripe",
    name: PAID_PLAN,
    active: true,
  });
  await insert("mod_billing_prices", {
    id: PAID_PRICE,
    provider: "stripe",
    product_id: PAID_PRODUCT,
    active: true,
    unit_amount: 1000,
    currency: "usd",
    type: "recurring",
    interval: "month",
    interval_count: 1,
  });
  await insert("mod_billing_subscriptions", {
    id: PAID_SUB,
    provider: "stripe",
    user_id: bothUserId,
    price_id: PAID_PRICE,
    status: "active",
    quantity: 1,
    current_period_end: new Date(
      Date.now() + 30 * 24 * 3600 * 1000,
    ).toISOString(),
    kind: "subscription",
    entitlement: "premium",
    store: "web",
  });
  await insert("mod_billing_subscriptions", {
    id: BOTH_GRANT,
    provider: "manual",
    user_id: bothUserId,
    price_id: PRICE,
    status: "active",
    quantity: 1,
    current_period_end: null,
    kind: "subscription",
    entitlement: "premium",
    store: "promotional",
    note: `Provided by ${PROVIDER}: project-2`,
  });
});

test.afterAll(async () => {
  await remove("mod_billing_subscriptions", GRANT);
  await remove("mod_billing_subscriptions", BOTH_GRANT);
  await remove("mod_billing_subscriptions", PAID_SUB);
  await remove("mod_billing_prices", PRICE);
  await remove("mod_billing_products", PRODUCT);
  await remove("mod_billing_prices", PAID_PRICE);
  await remove("mod_billing_products", PAID_PRODUCT);
  if (userId) await deleteAuthUser(userId);
  if (bothUserId) await deleteAuthUser(bothUserId);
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

test("a person who also pays for a plan keeps change/cancel and invoices", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await signInWithPasswordUI(page, BOTH_EMAIL, PASSWORD);
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), {
    timeout: 60_000,
  });
  await page.goto("/billing");
  // The open-ended grant is the row shown first.
  await expect(
    page.getByText(`${PLAN}: included with your ${PROVIDER} plan`),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText(`You also pay for ${PAID_PLAN} here.`),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("button", { name: "Change or cancel plan" }),
  ).toBeVisible();
  await expect(page.getByText("Invoices", { exact: true })).toBeVisible();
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
