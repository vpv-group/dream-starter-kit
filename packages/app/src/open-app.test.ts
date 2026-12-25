import { describe, expect, it } from "vitest";

import type { EmailLinkType } from "./auth";
import type { NativeAppInfo } from "./email-link";
import { openAppOffer, planEmailLink, stayOnWebUrl } from "./email-link";
import { nativePostSignInPath } from "./post-auth";

const SITE = "https://example.com";
const callback = (next: string, origin = SITE) =>
  `${origin}/auth/callback?next=${encodeURIComponent(next)}`;

describe("planEmailLink", () => {
  const plan = (redirectTo: string | null, type: EmailLinkType = "magiclink") =>
    planEmailLink({
      type,
      query: new URLSearchParams(redirectTo ? { redirect_to: redirectTo } : {}),
      siteUrl: SITE,
      hasScreen: (p) => ["/profile", "/a/chat"].includes(p),
    });

  it("goes home for the default destinations and the app's own scheme", () => {
    for (const r of [
      null,
      SITE,
      callback("/welcome"),
      callback("/a"),
      "dreamstarter://auth-callback",
      "https://evil.com/a/chat",
    ]) {
      expect(plan(r)).toEqual({ kind: "app", path: null });
    }
  });

  it("opens the matching screen, from the www or bare host", () => {
    const app = { kind: "app", path: "/a/chat" };
    expect(plan(callback("/a/chat"))).toEqual(app);
    expect(plan(callback("/a/chat", "https://www.example.com"))).toEqual(app);
  });

  it("leaves what the app has no screen for to the website", () => {
    expect(plan(callback("/oauth/authorize?client_id=x"))).toEqual({
      kind: "web",
    });
    expect(plan(callback("/checkout?plan=1"))).toEqual({ kind: "web" });
  });

  it("sends a password reset to the app's new-password screen", () => {
    expect(plan(callback("/reset-password"), "recovery")).toEqual({
      kind: "app",
      path: "/reset-password",
    });
  });

  it("returns an email change to the profile", () => {
    expect(plan(`${SITE}/profile`, "email_change")).toEqual({
      kind: "app",
      path: "/profile",
    });
    expect(plan(null, "email_change")).toEqual({
      kind: "app",
      path: "/profile",
    });
  });
});

describe("openAppOffer", () => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
  const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile";
  const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
  const app: NativeAppInfo = {
    ios: { scheme: "myapp" },
    android: { packageName: "com.example.app" },
  };
  const link = `${SITE}/confirm-email?token_hash=secret&type=magiclink`;
  const offer = (over: Partial<Parameters<typeof openAppOffer>[0]> = {}) =>
    openAppOffer({ link, userAgent: IPHONE, app, ...over });

  it("opens the code screen on iPhone without the token", () => {
    expect(offer()).toEqual({ platform: "ios", href: "myapp://enter-code" });
    expect(offer({ app: { ...app, ios: { scheme: null } } })).toEqual({
      platform: "ios",
      href: null,
    });
  });

  it("hands the link to the app's package on Android, falling back to the site", () => {
    const o = offer({ userAgent: ANDROID });
    expect(o?.href).toMatch(
      /^intent:\/\/example\.com\/confirm-email\?token_hash=secret&type=magiclink#Intent;scheme=https;package=com\.example\.app;/,
    );
    expect(o?.href).toContain(
      `S.browser_fallback_url=${encodeURIComponent(`${link}&open=web`)};end`,
    );
  });

  it("signs in right away on a computer or when the app isn't set up", () => {
    expect(offer({ userAgent: DESKTOP })).toBeNull();
    expect(offer({ app: { ios: null, android: null } })).toBeNull();
    expect(
      offer({ userAgent: ANDROID, app: { ...app, android: null } }),
    ).toBeNull();
  });

  it("signs in right away for links that must finish on the website", () => {
    expect(offer({ link: stayOnWebUrl(link) })).toBeNull();
    for (const type of ["recovery", "email_change"]) {
      expect(
        offer({ link: `${SITE}/confirm-email?token_hash=x&type=${type}` }),
      ).toBeNull();
    }
    const mcp = encodeURIComponent(callback("/oauth/authorize?client_id=x"));
    expect(offer({ link: `${link}&redirect_to=${mcp}` })).toBeNull();
    expect(offer({ link: `${SITE}/confirm-email` })).toBeNull();
  });
});

describe("nativePostSignInPath", () => {
  it("sends people who need a workspace to Workspaces, everyone else home", () => {
    const at = (reason: Parameters<typeof nativePostSignInPath>[0]["reason"]) =>
      nativePostSignInPath({ path: "/x", reason });
    expect(at("create-workspace")).toBe("/workspaces");
    expect(at("pending-invites")).toBe("/workspaces");
    expect(at("staff-admin")).toBeNull();
    expect(at("resume-onboarding")).toBeNull();
    expect(at("consumer")).toBeNull();
  });

  it("shows a failed invite on the invite screen", () => {
    expect(
      nativePostSignInPath({
        path: "/invite/abc?error=expired",
        reason: "token-failed",
      }),
    ).toBe("/invite/abc");
    expect(
      nativePostSignInPath({ path: "/join/abc", reason: "token-failed" }),
    ).toBeNull();
  });
});
