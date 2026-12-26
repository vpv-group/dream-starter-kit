import { describe, expect, it } from "vitest";

import type { PhoneSignup } from "./auth-settings";
import type { SignupProfile } from "./signup-steps";
import {
  namesMetadata,
  namesSchema,
  nextSignupStep as nextStep,
  signupStepOf,
  suggestNames,
} from "./signup-steps";

const nextSignupStep = (
  profile: SignupProfile | null,
  phoneSignup: PhoneSignup = "off",
) => nextStep(profile, { phoneSignup });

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

describe("the phone step", () => {
  const noPhone = { ...fresh, phone_verified_at: null, phone_skipped_at: null };
  const at = "2026-01-01T00:00:00Z";

  it("comes before the name, only when staff turned it on", () => {
    expect(nextSignupStep(noPhone, "off")).toBe("name");
    expect(nextSignupStep(noPhone, "optional")).toBe("phone");
    expect(nextSignupStep(noPhone, "required")).toBe("phone");
  });

  it("is done once the number is verified", () => {
    const verified = { ...noPhone, phone_verified_at: at };
    expect(nextSignupStep(verified, "required")).toBe("name");
  });

  it("can be put off only while it is optional", () => {
    const skipped = { ...noPhone, phone_skipped_at: at };
    expect(nextSignupStep(skipped, "optional")).toBe("name");
    expect(nextSignupStep(skipped, "required")).toBe("phone");
  });

  it("never interrupts finished accounts, staff or an older backend", () => {
    const done = { ...noPhone, signup_completed_at: at };
    expect(nextSignupStep(done, "required")).toBeNull();
    expect(
      nextSignupStep({ ...noPhone, is_staff: true }, "required"),
    ).toBeNull();
    expect(nextSignupStep(fresh, "required")).toBe("name");
  });

  it("is recognised from its website path, invite and all", () => {
    expect(signupStepOf("/welcome/phone?invite=abc")).toBe("phone");
    expect(signupStepOf("/welcome/name")).toBe("name");
    expect(signupStepOf("/a")).toBeNull();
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
