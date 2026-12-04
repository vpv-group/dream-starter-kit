import { describe, expect, it, vi } from "vitest";

import { oneTimeCharge } from "../src/server/one-time-charge";

const stripeWith = (retrieve: () => Promise<unknown>) =>
  ({ prices: { retrieve: vi.fn(retrieve) } }) as never;

describe("oneTimeCharge", () => {
  it("takes the amount and currency from the Stripe price", async () => {
    const stripe = stripeWith(() =>
      Promise.resolve({ active: true, unit_amount: 4900, currency: "eur" }),
    );
    await expect(oneTimeCharge(stripe, "price_1")).resolves.toEqual({
      amount: 4900,
      currency: "eur",
    });
  });

  it("refuses an archived price", async () => {
    const stripe = stripeWith(() =>
      Promise.resolve({ active: false, unit_amount: 4900, currency: "usd" }),
    );
    await expect(oneTimeCharge(stripe, "price_1")).resolves.toBeNull();
  });

  it("refuses a price without a fixed amount", async () => {
    const stripe = stripeWith(() =>
      Promise.resolve({ active: true, unit_amount: null, currency: "usd" }),
    );
    await expect(oneTimeCharge(stripe, "price_1")).resolves.toBeNull();
  });

  it("refuses when the price can't be read", async () => {
    const stripe = stripeWith(() => Promise.reject(new Error("no such price")));
    await expect(oneTimeCharge(stripe, "price_1")).resolves.toBeNull();
  });
});
