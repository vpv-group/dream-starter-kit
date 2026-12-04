import { describe, expect, it } from "vitest";

import { applyPricingToggle, planCadence } from "../src/pricing-toggle";

const monthly = { id: "m", pricingType: "recurring", interval: "month" };
const annual = { id: "a", pricingType: "recurring", interval: "year" };
const lifetime = { id: "l", pricingType: "one_time" };

describe("planCadence", () => {
  it("puts years on the annual side, other recurring on monthly", () => {
    expect(planCadence(annual)).toBe("annual");
    expect(planCadence(monthly)).toBe("monthly");
    expect(planCadence({ pricingType: "recurring", interval: "week" })).toBe(
      "monthly",
    );
    expect(planCadence(lifetime)).toBeNull();
  });
});

describe("applyPricingToggle", () => {
  const all = [monthly, annual, lifetime];

  it("starts on the billingToggleDefault side and keeps one-time plans", () => {
    expect(applyPricingToggle(all, undefined, "annual")).toEqual({
      plans: [annual, lifetime],
      selected: "annual",
    });
    expect(applyPricingToggle(all, undefined, "monthly").plans).toEqual([
      monthly,
      lifetime,
    ]);
  });

  it("lets the query pick a side, and ignores junk", () => {
    expect(applyPricingToggle(all, "annual", "monthly").selected).toBe(
      "annual",
    );
    expect(applyPricingToggle(all, "weekly", "annual").selected).toBe("annual");
    expect(applyPricingToggle(all, "weekly", null).selected).toBe("monthly");
  });

  it("has no toggle unless both sides have a plan", () => {
    expect(applyPricingToggle([monthly, lifetime], "annual", "annual")).toEqual(
      { plans: [monthly, lifetime], selected: null },
    );
    expect(applyPricingToggle([annual], undefined, "monthly").selected).toBe(
      null,
    );
  });
});
