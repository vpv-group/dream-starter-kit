import { expect, test } from "@playwright/test";

/**
 * The web app's half of native app sign-in (docs/AUTH.md → Email links open
 * the app, docs/TURNSTILE.md §3b): the verified-link files and the page the
 * app's CAPTCHA WebView loads. Their contents are unit-tested
 * (lib/native-app-links.test.ts, @acme/app captcha.test.ts); here we check the
 * routes are public, never redirect, and answer the right way for this
 * environment's config.
 */

test("verified-link files are public and 404 until configured", async ({
  request,
}) => {
  for (const path of [
    "/.well-known/apple-app-site-association",
    "/.well-known/assetlinks.json",
  ]) {
    const res = await request.get(path, { maxRedirects: 0 });
    // iOS reads the association file only without a redirect.
    expect(res.status(), path).not.toBe(307);
    expect([200, 404], path).toContain(res.status());
    expect(res.headers()["content-type"], path).toContain("application/json");
    if (res.status() === 404) {
      expect(await res.json(), path).toEqual({ error: "not configured" });
    }
  }
});

test("the native CAPTCHA page serves the Turnstile widget when configured", async ({
  request,
}) => {
  const res = await request.get("/native/turnstile", { maxRedirects: 0 });
  expect([200, 404]).toContain(res.status());
  if (res.status() === 200) {
    expect(res.headers()["content-type"]).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("challenges.cloudflare.com/turnstile/v0/api.js");
    // It posts tokens back to the app's WebView.
    expect(html).toContain("ReactNativeWebView");
  }
});
