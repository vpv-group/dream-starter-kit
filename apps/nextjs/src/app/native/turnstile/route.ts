import { buildTurnstileHtml } from "@acme/app";

import { env } from "~/env";

/**
 * The page the native app's CAPTCHA WebView loads (apps/expo/src/lib/captcha.tsx,
 * docs/TURNSTILE.md §3b): the Turnstile widget on this site's own origin, so it
 * runs like any page of the site (hostname list, cookies, storage). It posts
 * each token back to React Native. 404 while the CAPTCHA isn't configured.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const siteKey = env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!siteKey) {
    return new Response("CAPTCHA is not configured", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return new Response(buildTurnstileHtml(siteKey), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
