/** Plain helpers behind billing's Commerce actions (commerce-actions.tsx). */

/** `$1,234.50`, from cents. */
export function formatMoney(cents: number, currency = "usd"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

/** billing's staff support view of one account (`/billing?account=…`). */
export function billingSupportUrl(supabaseUserId: string): string {
  return `/billing?account=user:${encodeURIComponent(supabaseUserId)}`;
}

/**
 * The adapter route that resolves a Stripe Dashboard link with the right
 * test-mode / connected-account prefix (staff only).
 */
export function stripeDashboardLookupUrl(subscriptionId: string): string {
  return `/api/mod/billing-adapter-stripe/admin/dashboard-url?path=${encodeURIComponent(`subscriptions/${subscriptionId}`)}`;
}

/** A live-mode Stripe subscription link, the fallback when the lookup fails. */
export function stripeSubscriptionUrl(subscriptionId: string): string {
  return `https://dashboard.stripe.com/subscriptions/${encodeURIComponent(subscriptionId)}`;
}
