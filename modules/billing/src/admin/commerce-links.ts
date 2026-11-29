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

/** A Stripe subscription in the Stripe Dashboard. */
export function stripeSubscriptionUrl(subscriptionId: string): string {
  return `https://dashboard.stripe.com/subscriptions/${encodeURIComponent(subscriptionId)}`;
}
