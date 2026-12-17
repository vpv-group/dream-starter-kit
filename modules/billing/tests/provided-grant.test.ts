import { describe, expect, it } from "vitest";

import {
  billingSections,
  grantProvidedBy,
  paidPlanRow,
  parseProvidedBy,
  PROVIDED_BY_MAX_LENGTH,
  providedPlanTitle,
} from "../src/provided-grant";

describe("parseProvidedBy", () => {
  it("reads the name between the prefix and the first ': '", () => {
    expect(parseProvidedBy("Provided by Acme: project 42")).toBe("Acme");
    expect(parseProvidedBy("Provided by Acme Labs: a: b")).toBe("Acme Labs");
  });

  it("trims the note's leading whitespace and the name", () => {
    expect(parseProvidedBy("   Provided by   Acme  : ref")).toBe("Acme");
    expect(parseProvidedBy("Provided by Acme: ")).toBe("Acme");
  });

  it("returns null without the prefix, without ': ', or with no name", () => {
    expect(parseProvidedBy(null)).toBeNull();
    expect(parseProvidedBy(undefined)).toBeNull();
    expect(parseProvidedBy("")).toBeNull();
    expect(parseProvidedBy("Partner")).toBeNull();
    expect(parseProvidedBy("provided by Acme: ref")).toBeNull();
    expect(parseProvidedBy("Provided by Acme")).toBeNull();
    expect(parseProvidedBy("Provided by Acme:ref")).toBeNull();
    expect(parseProvidedBy("Provided by : ref")).toBeNull();
    expect(parseProvidedBy("Provided by    : ref")).toBeNull();
  });

  it("caps long names", () => {
    const long = "A".repeat(200);
    const name = parseProvidedBy(`Provided by ${long}: ref`);
    expect(name).toHaveLength(PROVIDED_BY_MAX_LENGTH);
    expect(PROVIDED_BY_MAX_LENGTH).toBe(80);
  });
});

describe("grantProvidedBy", () => {
  it("only counts staff grants", () => {
    expect(
      grantProvidedBy({ provider: "manual", note: "Provided by A: x" }),
    ).toBe("A");
    expect(
      grantProvidedBy({ provider: "stripe", note: "Provided by A: x" }),
    ).toBeNull();
  });
});

describe("providedPlanTitle", () => {
  it("names the plan and who provides it", () => {
    expect(providedPlanTitle("Pro", "Acme")).toBe(
      "Pro: included with your Acme plan",
    );
    expect(providedPlanTitle(null, "Acme")).toBe(
      "Your plan: included with your Acme plan",
    );
  });
});

describe("paidPlanRow", () => {
  const grant = { provider: "manual", store: "promotional", id: "grant" };
  const paid = { provider: "stripe", store: "web", id: "paid" };

  it("finds the paid plan whichever row sorts first", () => {
    expect(paidPlanRow([grant, paid])?.id).toBe("paid");
    expect(paidPlanRow([paid, grant])?.id).toBe("paid");
  });

  it("is null for grants only, promotional rows and no rows", () => {
    expect(paidPlanRow([grant])).toBeNull();
    expect(paidPlanRow([{ provider: "stripe", store: "promotional" }])).toBe(
      null,
    );
    expect(paidPlanRow([])).toBeNull();
    expect(paidPlanRow(null)).toBeNull();
    expect(paidPlanRow(undefined)).toBeNull();
  });
});

describe("billingSections", () => {
  const grant = { provider: "manual", store: "promotional" };
  const paid = { provider: "stripe", store: "web" };

  it("keeps change/cancel and invoices when a provided grant sorts first", () => {
    expect(
      billingSections({
        rows: [grant, paid],
        providedBy: "Acme",
        invoiceCount: 0,
      }),
    ).toEqual({ manage: true, invoices: true });
  });

  it("shows neither for an account that only holds a provided grant", () => {
    expect(
      billingSections({ rows: [grant], providedBy: "Acme", invoiceCount: 0 }),
    ).toEqual({ manage: false, invoices: false });
  });

  it("shows past invoices next to a provided grant, without change/cancel", () => {
    expect(
      billingSections({ rows: [grant], providedBy: "Acme", invoiceCount: 2 }),
    ).toEqual({ manage: false, invoices: true });
  });

  it("is unchanged without a provided grant", () => {
    expect(
      billingSections({ rows: [paid], providedBy: null, invoiceCount: 0 }),
    ).toEqual({ manage: true, invoices: true });
    // A plain staff grant: Upgrade instead of change/cancel, invoices shown.
    expect(
      billingSections({ rows: [grant], providedBy: null, invoiceCount: 0 }),
    ).toEqual({ manage: false, invoices: true });
    expect(
      billingSections({ rows: [], providedBy: null, invoiceCount: 0 }),
    ).toEqual({ manage: false, invoices: true });
    // A staff grant on top of a paid plan keeps the paid plan's portal.
    expect(
      billingSections({
        rows: [grant, paid],
        providedBy: null,
        invoiceCount: 0,
      }),
    ).toEqual({ manage: true, invoices: true });
  });
});
