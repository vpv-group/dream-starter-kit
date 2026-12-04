import { describe, expect, it } from "vitest";

import {
  billingSupportUrl,
  formatMoney,
  stripeDashboardLookupUrl,
  stripeSubscriptionUrl,
} from "../src/admin/commerce-links";

describe("Commerce links", () => {
  it("formats cents as money", () => {
    expect(formatMoney(123450)).toBe("$1,234.50");
    expect(formatMoney(900, "eur")).toBe("€9.00");
  });

  it("links to billing's support view and to Stripe", () => {
    expect(billingSupportUrl("a1b2")).toBe("/billing?account=user:a1b2");
    expect(stripeSubscriptionUrl("sub_123")).toBe(
      "https://dashboard.stripe.com/subscriptions/sub_123",
    );
    expect(stripeDashboardLookupUrl("sub_123")).toBe(
      "/api/mod/billing-adapter-stripe/admin/dashboard-url?path=subscriptions%2Fsub_123",
    );
  });
});
