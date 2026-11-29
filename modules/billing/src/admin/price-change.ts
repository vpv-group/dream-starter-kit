/**
 * Which pricing fields of a plan changed since it was saved. Payment
 * providers can't edit a price (Stripe's are immutable), so saving any of
 * these on a plan that is already synced creates a new price and retires the
 * old one; the plan's Save button asks first (./plan-actions.tsx).
 */
export const PRICE_FIELDS = {
  pricingType: "Billing Type",
  unitAmount: "Price",
  currency: "Currency",
  interval: "Interval",
  intervalCount: "Interval Count",
} as const;

export type PriceField = keyof typeof PRICE_FIELDS;

type Values = Partial<Record<PriceField, unknown>>;

const norm = (field: PriceField, value: unknown): unknown => {
  if (value === undefined || value === "") return null;
  if (field === "currency" && typeof value === "string") {
    return value.trim().toLowerCase();
  }
  if (field === "unitAmount" || field === "intervalCount") {
    const n = typeof value === "string" ? Number(value) : value;
    return typeof n === "number" && Number.isFinite(n) ? n : null;
  }
  return value;
};

/** The labels of the pricing fields that differ, in a stable order. */
export function priceChanges(saved: Values, current: Values): string[] {
  const recurring = (current.pricingType ?? saved.pricingType) === "recurring";
  return (Object.keys(PRICE_FIELDS) as PriceField[])
    .filter((field) => {
      // The interval only matters for subscriptions.
      if (!recurring && (field === "interval" || field === "intervalCount")) {
        return false;
      }
      return norm(field, saved[field]) !== norm(field, current[field]);
    })
    .map((field) => PRICE_FIELDS[field]);
}
