import { describe, expect, it } from "vitest";

import { stripeDashboardUrl } from "../src/stripe/dashboard";

describe("stripeDashboardUrl", () => {
  it("uses the bare dashboard for live keys", () => {
    expect(
      stripeDashboardUrl(
        { source: "env", accountId: null, livemode: true },
        "customers/cus_1",
      ),
    ).toBe("https://dashboard.stripe.com/customers/cus_1");
  });

  it("adds /test for test-mode keys", () => {
    expect(
      stripeDashboardUrl(
        { source: "env", accountId: null, livemode: false },
        "subscriptions/sub_1",
      ),
    ).toBe("https://dashboard.stripe.com/test/subscriptions/sub_1");
  });

  it("puts a connected account first", () => {
    expect(
      stripeDashboardUrl(
        { source: "meetdream", accountId: "acct_9", livemode: false },
        "subscriptions/sub_1",
      ),
    ).toBe("https://dashboard.stripe.com/acct_9/test/subscriptions/sub_1");
  });

  it("falls back to live without credentials", () => {
    expect(stripeDashboardUrl(null, "customers/cus_1")).toBe(
      "https://dashboard.stripe.com/customers/cus_1",
    );
  });
});
