export type PricingCadence = "monthly" | "annual";

interface CadencePlan {
  pricingType?: string | null;
  interval?: string | null;
  intervalCount?: number | null;
}

/** Which toggle side a plan sits on; one-time plans belong to neither. */
export function planCadence(plan: CadencePlan): PricingCadence | null {
  if (plan.pricingType === "one_time") return null;
  return plan.interval === "year" ? "annual" : "monthly";
}

export interface PricingView<T> {
  /** Plans to draw, in their original order. */
  plans: T[];
  /** The selected side, or null when the page has no toggle. */
  selected: PricingCadence | null;
}

/**
 * Applies the monthly/annual toggle to the page's plans. The toggle only
 * exists when both sides have a plan; one-time plans always show. An unknown
 * `requested` value falls back to the `billingToggleDefault` setting.
 */
export function applyPricingToggle<T extends CadencePlan>(
  plans: T[],
  requested: string | undefined,
  fallback: string | null | undefined,
): PricingView<T> {
  const sides = new Set(plans.map(planCadence));
  if (!sides.has("monthly") || !sides.has("annual")) {
    return { plans, selected: null };
  }
  const valid = (v: string | null | undefined): v is PricingCadence =>
    v === "monthly" || v === "annual";
  const selected = valid(requested)
    ? requested
    : valid(fallback)
      ? fallback
      : "monthly";
  return {
    plans: plans.filter((p) => {
      const side = planCadence(p);
      return side === null || side === selected;
    }),
    selected,
  };
}
