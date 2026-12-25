import { describe, expect, it } from "vitest";

import {
  namesMetadata,
  namesSchema,
  nextSignupStep,
  suggestNames,
} from "./signup-steps";

const fresh = {
  first_name: null,
  last_name: null,
  signup_completed_at: null,
  is_staff: false,
  is_anonymous: false,
};

describe("nextSignupStep", () => {
  it("asks a new account for whichever name is missing", () => {
    expect(nextSignupStep(fresh)).toBe("name");
    expect(nextSignupStep({ ...fresh, first_name: "Ada" })).toBe("name");
    expect(nextSignupStep({ ...fresh, last_name: "  " })).toBe("name");
  });

  it("asks nothing once both names are there", () => {
    expect(
      nextSignupStep({ ...fresh, first_name: "Ada", last_name: "Lovelace" }),
    ).toBeNull();
  });

  it("never sends an account that finished sign-up through it again", () => {
    expect(
      nextSignupStep({ ...fresh, signup_completed_at: "2026-01-01T00:00:00Z" }),
    ).toBeNull();
  });

  it("skips staff, anonymous visitors and a missing profile", () => {
    expect(nextSignupStep({ ...fresh, is_staff: true })).toBeNull();
    expect(nextSignupStep({ ...fresh, is_anonymous: true })).toBeNull();
    expect(nextSignupStep(null)).toBeNull();
  });

  it("asks nothing on a backend that has no name columns yet", () => {
    expect(nextSignupStep({ is_staff: false })).toBeNull();
  });
});

describe("namesMetadata", () => {
  it("sends trimmed parts and a display name", () => {
    expect(namesMetadata({ firstName: " Ada ", lastName: "Lovelace" })).toEqual(
      {
        display_name: "Ada Lovelace",
        first_name: "Ada",
        last_name: "Lovelace",
      },
    );
    expect(namesMetadata({ firstName: "Ada", lastName: "" })).toEqual({
      display_name: "Ada",
      first_name: "Ada",
    });
  });

  it("sends nothing when the form was left blank", () => {
    expect(namesMetadata({ firstName: " ", lastName: "" })).toBeUndefined();
    expect(namesMetadata({})).toBeUndefined();
  });
});

describe("suggestNames", () => {
  it("prefers saved names, then provider parts, then a split full name", () => {
    expect(
      suggestNames(
        { first_name: "Ada", last_name: null },
        { full_name: "Augusta King" },
      ),
    ).toEqual({ firstName: "Ada", lastName: "King" });
    expect(
      suggestNames(null, {
        given_name: "Mary Ann",
        family_name: "Evans",
        full_name: "Mary Ann Evans",
      }),
    ).toEqual({ firstName: "Mary Ann", lastName: "Evans" });
    expect(suggestNames(null, { name: "Vincent van Gogh" })).toEqual({
      firstName: "Vincent",
      lastName: "van Gogh",
    });
  });

  it("suggests nothing from an email or junk", () => {
    const none = { firstName: "", lastName: "" };
    expect(suggestNames(null, { name: "ada@example.com" })).toEqual(none);
    expect(suggestNames(null, { name: 42 })).toEqual(none);
    expect(suggestNames(null, null)).toEqual(none);
  });
});

describe("namesSchema", () => {
  it("needs both names", () => {
    expect(
      namesSchema.safeParse({ firstName: "Ada", lastName: " " }).success,
    ).toBe(false);
    expect(namesSchema.parse({ firstName: " Ada", lastName: "L " })).toEqual({
      firstName: "Ada",
      lastName: "L",
    });
  });
});
