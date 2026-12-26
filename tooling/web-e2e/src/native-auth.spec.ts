import type { Page } from "@playwright/test";
import { devices, expect, test } from "@playwright/test";

import { createConfirmedUser, fetchAuthEmail } from "./helpers";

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

/** Call Supabase Auth directly with the public key, as the native app does. */
function gotrue(path: string, body: unknown): Promise<Response> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
  return fetch(`${url}/auth/v1/${path}`, {
    method: "POST",
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

/** A sign-in email, asked for the way the native app does. */
async function requestSignInEmail(email: string): Promise<{
  link: string;
  code: string | null;
}> {
  await createConfirmedUser(email, "password123", "Native Person");
  const res = await gotrue(
    `otp?redirect_to=${encodeURIComponent("dreamstarter://auth-callback")}`,
    { email, create_user: false },
  );
  expect(res.ok).toBe(true);
  return fetchAuthEmail(email);
}

const uniqueEmail = (label: string) =>
  `e2e-native-${label}-${Date.now()}@example.com`;

const chooser = (page: Page) =>
  page.getByRole("heading", { name: "Where do you want to sign in?" });

test.describe("an emailed link in an iPhone browser", () => {
  test.use({ userAgent: devices["iPhone 15"].userAgent });

  test("asks before using the link, so the code still works in the app", async ({
    page,
    request,
  }) => {
    const email = uniqueEmail("ios");
    const { link, code } = await requestSignInEmail(email);
    await page.goto(link);
    await expect(chooser(page)).toBeVisible();
    // The app's code screen, with no token in the URL.
    await expect(
      page.getByRole("link", { name: "Open the app" }),
    ).toHaveAttribute("href", "exampleapp://enter-code");

    // What the app then does: verify the code, and ask the site where to go.
    const verified = await gotrue("verify", {
      email,
      token: code,
      type: "email",
    });
    expect(verified.ok).toBe(true);
    const { access_token: token } = (await verified.json()) as {
      access_token: string;
    };
    const postSignIn = async () => {
      const res = await request.post("/api/auth/post-sign-in", {
        headers: { Authorization: `Bearer ${token}` },
        data: {},
      });
      expect(res.status()).toBe(200);
      return res.json() as Promise<unknown>;
    };
    // The app shows "You're all set" on the first answer only.
    expect(await postSignIn()).toEqual({
      path: "/a",
      reason: "consumer",
      signupCompleted: true,
    });
    expect(await postSignIn()).toEqual({
      path: "/a",
      reason: "consumer",
      signupCompleted: false,
    });
  });

  test("continues on the website when asked", async ({ page }) => {
    const { link } = await requestSignInEmail(uniqueEmail("web"));
    await page.goto(link);
    await expect(chooser(page)).toBeVisible();
    await page.getByRole("button", { name: "Continue on the website" }).click();
    await page.waitForURL(/\/a(\/|\?|$)/, { timeout: 60_000 });
  });
});

test.describe("an emailed link in an Android browser", () => {
  test.use({ userAgent: devices["Pixel 7"].userAgent });

  test("hands the link only to the app's package", async ({ page }) => {
    await page.goto("/confirm-email?token_hash=unused&type=magiclink");
    const href = await page
      .getByRole("link", { name: "Open the app" })
      .getAttribute("href");
    expect(href).toMatch(/^intent:\/\/.*token_hash=unused/);
    expect(href).toContain(";package=com.example.app;");
  });
});

test("post-sign-in refuses a caller with no session", async ({ request }) => {
  const res = await request.post("/api/auth/post-sign-in", { data: {} });
  expect(res.status()).toBe(401);
});

test("the app can read the seeded welcome slides signed out", async ({
  request,
}) => {
  // The query useOnboardingSlides sends (@acme/app).
  const res = await request.get(
    "/cms-api/onboarding?depth=1&where[active][equals]=true&sort=order",
  );
  expect(res.status()).toBe(200);
  const { docs } = (await res.json()) as {
    docs: { layout: string; title: string }[];
  };
  expect(docs.map((d) => d.layout)).toEqual(["brand", "picture", "picture"]);
  expect(docs[0]?.title).toBe("Welcome");
});
