import { describe, expect, it } from "vitest";

import {
  grantProvidedBy,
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
