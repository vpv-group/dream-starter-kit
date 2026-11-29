import { describe, expect, it } from "vitest";

import { priceChanges } from "../src/admin/price-change";

const saved = {
  pricingType: "recurring",
  unitAmount: 1900,
  currency: "usd",
  interval: "month",
  intervalCount: 1,
};

describe("priceChanges", () => {
  it("is empty when nothing about the price changed", () => {
    expect(priceChanges(saved, { ...saved })).toEqual([]);
    // Form values arrive as strings and with different casing.
    expect(
      priceChanges(saved, { ...saved, unitAmount: "1900", currency: "USD" }),
    ).toEqual([]);
  });

  it("names each pricing field that changed", () => {
    expect(
      priceChanges(saved, { ...saved, unitAmount: 2900, interval: "year" }),
    ).toEqual(["Price", "Interval"]);
    expect(priceChanges(saved, { ...saved, currency: "eur" })).toEqual([
      "Currency",
    ]);
  });

  it("ignores the interval on a one-time plan", () => {
    const lifetime = { ...saved, pricingType: "one_time" };
    expect(priceChanges(lifetime, { ...lifetime, interval: "year" })).toEqual(
      [],
    );
    expect(priceChanges(saved, { ...saved, pricingType: "one_time" })).toEqual([
      "Billing Type",
    ]);
  });
});
