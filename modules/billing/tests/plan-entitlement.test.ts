import { describe, expect, it, vi } from "vitest";

import type { NormalizedSubscription } from "../src/server/core/types";
import { withPlanEntitlement } from "../src/server/core/plan-entitlement";

const sub = (over: Partial<NormalizedSubscription> = {}) =>
  ({
    provider: "stripe",
    id: "sub_1",
    userId: "u1",
    priceId: "price_1",
    status: "active",
    currentPeriodEnd: null,
    planId: "7",
    ...over,
  }) satisfies NormalizedSubscription;

const payloadWith = (find: () => Promise<unknown>) => {
  const findByID = vi.fn(find);
  return { getPayload: () => Promise.resolve({ findByID } as never), findByID };
};

describe("withPlanEntitlement", () => {
  it("records a Members plan as members", async () => {
    const p = payloadWith(() => Promise.resolve({ entitlement: "members" }));
    const out = await withPlanEntitlement(sub(), p.getPayload);
    expect(out.entitlement).toBe("members");
    expect(p.findByID).toHaveBeenCalledWith(
      expect.objectContaining({ collection: "mod-billing-plans", id: "7" }),
    );
  });

  it("leaves a Premium plan on the premium default", async () => {
    const p = payloadWith(() => Promise.resolve({ entitlement: "premium" }));
    expect((await withPlanEntitlement(sub(), p.getPayload)).entitlement).toBe(
      undefined,
    );
  });

  it("keeps an entitlement the purchase already carries", async () => {
    const p = payloadWith(() => Promise.resolve({ entitlement: "members" }));
    const out = await withPlanEntitlement(
      sub({ entitlement: "premium" }),
      p.getPayload,
    );
    expect(out.entitlement).toBe("premium");
    expect(p.findByID).not.toHaveBeenCalled();
  });

  it("skips the lookup without a plan or a Payload", async () => {
    const p = payloadWith(() => Promise.resolve({ entitlement: "members" }));
    expect(
      await withPlanEntitlement(sub({ planId: null }), p.getPayload),
    ).toEqual(sub({ planId: null }));
    expect(await withPlanEntitlement(sub())).toEqual(sub());
    expect(p.findByID).not.toHaveBeenCalled();
  });

  it("falls back to premium when the plan can't be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const p = payloadWith(() => Promise.reject(new Error("not found")));
    expect((await withPlanEntitlement(sub(), p.getPayload)).entitlement).toBe(
      undefined,
    );
  });
});
