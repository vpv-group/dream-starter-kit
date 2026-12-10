import { describe, expect, it } from "vitest";

import { continueTo, safeInternalPath } from "./continue-to";

const ORIGIN = "https://app.example.com";
const go = (qs: string, fallback = "/welcome") =>
  continueTo(new URLSearchParams(qs), fallback, ORIGIN);

describe("continueTo (confirm-email open-redirect guard)", () => {
  it("follows a same-origin next path", () => {
    expect(go("next=/a/b?x=1")).toBe(`${ORIGIN}/a/b?x=1`);
  });

  it("falls back for off-origin or malformed next values", () => {
    for (const next of [
      "//evil.com",
      "/\\evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "https://evil.com",
      "javascript:alert(1)",
      "evil.com",
    ]) {
      expect(go(`next=${encodeURIComponent(next)}`), next).toBe(
        `${ORIGIN}/welcome`,
      );
    }
  });

  it("unwraps the sign-in forms' /auth/callback?next= redirect_to", () => {
    const callback = `${ORIGIN}/auth/callback?next=${encodeURIComponent("/checkout?plan=3")}`;
    expect(go(`redirect_to=${encodeURIComponent(callback)}`)).toBe(
      `${ORIGIN}/checkout?plan=3`,
    );
    const evil = `${ORIGIN}/auth/callback?next=${encodeURIComponent("//evil.com")}`;
    expect(go(`redirect_to=${encodeURIComponent(evil)}`)).toBe(
      `${ORIGIN}/welcome`,
    );
    // The mobile app's deep link is not a page here.
    expect(go("redirect_to=dreamstarter%3A%2F%2Fauth-callback")).toBe(
      `${ORIGIN}/welcome`,
    );
  });

  it("follows a same-origin redirect_to and unwraps /confirm-email", () => {
    expect(
      go(`redirect_to=${encodeURIComponent(`${ORIGIN}/profile?t=1`)}`),
    ).toBe(`${ORIGIN}/profile?t=1`);
    const wrapped = `${ORIGIN}/confirm-email?next=${encodeURIComponent("/p/1")}`;
    expect(go(`redirect_to=${encodeURIComponent(wrapped)}`)).toBe(
      `${ORIGIN}/p/1`,
    );
    const evilInner = `${ORIGIN}/confirm-email?next=${encodeURIComponent("//evil.com")}`;
    expect(go(`redirect_to=${encodeURIComponent(evilInner)}`)).toBe(
      `${ORIGIN}/welcome`,
    );
  });

  it("ignores a cross-origin redirect_to", () => {
    expect(
      go(`redirect_to=${encodeURIComponent("https://evil.com/x")}`, "/profile"),
    ).toBe(`${ORIGIN}/profile`);
  });
});

describe("safeInternalPath", () => {
  it("keeps in-app paths with their query and hash", () => {
    expect(safeInternalPath("/billing?account=org:1#plan")).toBe(
      "/billing?account=org:1#plan",
    );
    expect(safeInternalPath("/oauth/authorize?client_id=a&state=b")).toBe(
      "/oauth/authorize?client_id=a&state=b",
    );
  });

  it("refuses anything a browser would take off-site", () => {
    for (const value of [
      "//evil.com",
      "/\\evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "/\t\\evil.com",
      "https://evil.com",
      "evil.com",
      "",
      null,
      undefined,
    ]) {
      expect(safeInternalPath(value)).toBeNull();
    }
  });
});
