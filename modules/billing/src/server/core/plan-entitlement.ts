import type { BasePayload } from "payload";

import type { NormalizedSubscription } from "./types";

/**
 * A purchase's entitlement comes from the plan it bought ("Members" or
 * "Premium", set on the plan in /admin). Providers only know the plan id, so
 * the ledger resolves it here for every provider. A purchase that already
 * carries one (a staff grant) keeps it; an unknown or unreadable plan falls
 * back to premium, the ledger default.
 */
export async function withPlanEntitlement(
  sub: NormalizedSubscription,
  getPayload?: () => Promise<BasePayload>,
): Promise<NormalizedSubscription> {
  if (sub.entitlement || sub.planId == null || !getPayload) return sub;
  try {
    const payload = await getPayload();
    const plan = await payload.findByID({
      collection: "mod-billing-plans",
      id: sub.planId,
      depth: 0,
    });
    return plan.entitlement === "members"
      ? { ...sub, entitlement: "members" }
      : sub;
  } catch (err) {
    console.warn("[billing] could not read the plan's entitlement", err);
    return sub;
  }
}
