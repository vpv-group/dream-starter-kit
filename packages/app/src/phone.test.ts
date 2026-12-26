import { describe, expect, it } from "vitest";

import { countryOf, formatPhone, phoneStart, toE164, typePhone } from "./phone";

/** Type `keys` one at a time after `start`, as a number pad does. */
const type = (start: string, keys: string) =>
  [...keys].reduce((value, key) => typePhone(value + key, value, "US"), start);

describe("countryOf", () => {
  it("reads the region of a locale, not its script", () => {
    expect(countryOf("en-GB")).toBe("GB");
    expect(countryOf("es_AR")).toBe("AR");
    expect(countryOf("zh-Hant-TW")).toBe("TW");
  });

  it("falls back to the United States", () => {
    expect(countryOf("en")).toBe("US");
    expect(countryOf("en-ZZ")).toBe("US");
    expect(countryOf(undefined)).toBe("US");
  });
});

describe("typePhone", () => {
  it("spaces out a number as it is typed", () => {
    expect(type(phoneStart("US"), "7145550100")).toBe("+1 714 555 0100");
    expect(type("+", "442079460958")).toBe("+44 20 7946 0958");
  });

  it("reads an autofilled number without a country code as local", () => {
    expect(typePhone("(714) 555-0100", "+1 ", "US")).toBe("+1 714 555 0100");
    expect(typePhone("020 7946 0958", "+44 ", "GB")).toBe("+44 20 7946 0958");
    expect(typePhone("1 714 555 0100", "+1 ", "US")).toBe("+1 714 555 0100");
  });

  it("keeps the plus and lets every digit be deleted", () => {
    expect(typePhone("", "+", "US")).toBe("+");
    expect(typePhone("1 714", "+1 714", "US")).toBe("+1 714");
    let value = "+1 714 555 0100";
    for (let i = 0; i < 20 && value !== "+"; i++) {
      value = typePhone(value.slice(0, -1), value, "US");
    }
    expect(value).toBe("+");
  });
});

describe("typePhone around the prefilled code", () => {
  it("puts digits typed before the code after it", () => {
    expect(typePhone("7+1 ", "+1 ", "US")).toBe("+1 7");
  });

  it("lets a pasted number with its own code replace the prefill", () => {
    for (const text of ["+1 +44 7700 900123", "+44 7700 900123+1 "]) {
      expect(typePhone(text, "+1 ", "US")).toBe("+44 7700 900123");
    }
    expect(typePhone("+1 +1 (714) 555-0100", "+1 ", "US")).toBe(
      "+1 714 555 0100",
    );
  });
});

describe("toE164 and formatPhone", () => {
  it("accepts whole numbers only", () => {
    expect(toE164("+1 714 555 0100")).toBe("+17145550100");
    expect(toE164("+1 714 555")).toBeNull();
    expect(toE164("+")).toBeNull();
    // An area code newer than the numbering data still counts.
    expect(toE164("+1 555 555 0100")).toBe("+15555550100");
  });

  it("formats a stored number and leaves other text alone", () => {
    expect(formatPhone("+17145550100")).toBe("+1 714 555 0100");
    expect(formatPhone("ext. 12")).toBe("ext. 12");
  });
});
