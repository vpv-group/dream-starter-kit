import { describe, expect, it } from "vitest";

import { isCaptchaNeeded } from "./use-captcha";

describe("isCaptchaNeeded", () => {
  it("is needed for a logged-out visitor", () => {
    expect(isCaptchaNeeded({ user: null, isLoading: false })).toBe(true);
  });

  it("is needed for an anonymous session (about to convert or sign in)", () => {
    expect(
      isCaptchaNeeded({ user: { is_anonymous: true }, isLoading: false }),
    ).toBe(true);
  });

  it("is not needed once a permanent user is signed in", () => {
    expect(
      isCaptchaNeeded({ user: { is_anonymous: false }, isLoading: false }),
    ).toBe(false);
    expect(isCaptchaNeeded({ user: {}, isLoading: false })).toBe(false);
  });

  it("waits for the session to load, so returning users never see a widget", () => {
    expect(isCaptchaNeeded({ user: null, isLoading: true })).toBe(false);
  });
});
