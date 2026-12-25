/**
 * Where an auth email's link should be finished: in the native app or on the
 * website. Pure rules shared by the app's confirm-email screen and the web
 * page (docs/AUTH.md → Email links open the app).
 */
import type { EmailLinkType } from "./auth";
import { continueTo } from "./continue-to";

/**
 * Added to a link that must stay on the website (`&open=web`): the page then
 * signs in right away instead of offering the app.
 */
export const STAY_ON_WEB_PARAM = "open";
const STAY_ON_WEB_VALUE = "web";

/** The same link, marked to finish on the website. */
export function stayOnWebUrl(link: string): string {
  const url = new URL(link);
  url.searchParams.set(STAY_ON_WEB_PARAM, STAY_ON_WEB_VALUE);
  return url.toString();
}

/** Website flows the app can't continue, so their links never offer it. */
const WEB_ONLY_PREFIXES = ["/oauth", "/checkout", "/admin", "/cms-setup"];

export function isWebOnlyPath(path: string): boolean {
  const pathname = path.split(/[?#]/)[0] ?? "";
  return WEB_ONLY_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/** Destinations that just mean "the signed-in home", which both apps decide. */
const HOME_PATHS = new Set(["/", "/a", "/welcome"]);

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

/**
 * The website path a link continues to, or null for the default home. The
 * link's `redirect_to` may use the site's www or bare host; anything else
 * (including the app's own scheme) counts as the default.
 */
function linkPath(query: URLSearchParams, siteUrl: string): string | null {
  let origin = new URL(siteUrl).origin;
  const redirectTo = query.get("redirect_to");
  if (redirectTo) {
    try {
      const url = new URL(redirectTo);
      const site = new URL(siteUrl);
      if (
        url.protocol === site.protocol &&
        bareHost(url.host) === bareHost(site.host)
      ) {
        origin = url.origin;
      }
    } catch {
      /* not a URL: continueTo falls back too */
    }
  }
  const target = continueTo(query, "/welcome", origin).slice(origin.length);
  return HOME_PATHS.has(target.split(/[?#]/)[0] ?? "") ? null : target;
}

export type EmailLinkPlan =
  /** Verify in the app, then open `path` (null = the usual after-sign-in home). */
  | { kind: "app"; path: string | null }
  /** The app has no screen for where this link leads: finish on the website. */
  | { kind: "web" };

/** What the native app does with an auth email link the phone handed it. */
export function planEmailLink(input: {
  type: EmailLinkType;
  query: URLSearchParams;
  siteUrl: string;
  /** Whether the app has a screen for a website path. */
  hasScreen: (path: string) => boolean;
}): EmailLinkPlan {
  if (input.type === "recovery")
    return { kind: "app", path: "/reset-password" };
  const path = linkPath(input.query, input.siteUrl);
  if (input.type === "email_change" && path === null) {
    return { kind: "app", path: "/profile" };
  }
  if (path === null) return { kind: "app", path: null };
  return input.hasScreen(path) ? { kind: "app", path } : { kind: "web" };
}

/** What the site knows about its native app (server env, passed to the page). */
export interface NativeAppInfo {
  ios: { scheme: string | null } | null;
  android: { packageName: string } | null;
}

export type OpenAppOffer =
  /** Hands this exact link to the app; without the app, stays on the website. */
  | { platform: "android"; href: string }
  /** Opens the app's code screen (no token in the URL), when a scheme is set. */
  | { platform: "ios"; href: string | null };

/**
 * On a phone browser, the "Open the app" choice to show before the link's
 * one-time token is used, or null to sign in on the website right away. The
 * browser gets here when the phone didn't hand the link to the app: it isn't
 * installed, or a mail app opened its own browser.
 *
 * - Android: an `intent:` URL limited to the app's package, so no other app
 *   can receive the token.
 * - iPhone: a page can't hand its own link to the app, and the token must not
 *   travel through a custom scheme another app could claim. So the button
 *   opens the code screen, for the 6-digit code from the same email.
 */
export function openAppOffer(input: {
  link: string;
  userAgent: string;
  app: NativeAppInfo;
}): OpenAppOffer | null {
  const url = new URL(input.link);
  const query = url.searchParams;
  if (!query.get("token_hash")) return null;
  if (query.get(STAY_ON_WEB_PARAM) === STAY_ON_WEB_VALUE) return null;
  // Sign-in links only: an email change or password reset has no code to type.
  if (!["signup", "magiclink", "email"].includes(query.get("type") ?? "signup"))
    return null;
  const path = linkPath(query, url.origin);
  if (path !== null && isWebOnlyPath(path)) return null;

  if (/Android/i.test(input.userAgent)) {
    if (!input.app.android) return null;
    const fallback = encodeURIComponent(stayOnWebUrl(input.link));
    return {
      platform: "android",
      href:
        `intent://${url.host}${url.pathname}${url.search}` +
        `#Intent;scheme=${url.protocol.slice(0, -1)};` +
        `package=${input.app.android.packageName};` +
        `S.browser_fallback_url=${fallback};end`,
    };
  }
  if (/iPhone|iPod/i.test(input.userAgent)) {
    if (!input.app.ios) return null;
    const { scheme } = input.app.ios;
    return {
      platform: "ios",
      href: scheme ? `${scheme}://enter-code` : null,
    };
  }
  return null;
}
