import type Stripe from "stripe";

/**
 * What an on-site one-time purchase charges: the Stripe price's own amount, so
 * the charge matches what Stripe has even when a Payload edit hasn't synced
 * yet. Returns null when the price can't be read or has no fixed amount.
 */
export async function oneTimeCharge(
  stripe: Pick<Stripe, "prices">,
  priceId: string,
): Promise<{ amount: number; currency: string } | null> {
  const price = await stripe.prices.retrieve(priceId).catch(() => null);
  if (!price?.active || price.unit_amount == null) return null;
  return { amount: price.unit_amount, currency: price.currency };
}
