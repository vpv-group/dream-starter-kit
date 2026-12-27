import { requestOrigin } from "./mcp/origin";

/**
 * One site, two addresses (`example.com` and `www.example.com`).
 *
 * When the host (Vercel) redirects one to the other, every request is
 * redirected, including an MCP client's. HTTP clients drop the Authorization
 * header when a redirect changes the host, so an AI assistant connected to the
 * redirecting address signs in and is then refused (401). Apple won't follow a
 * redirect to read `/.well-known/apple-app-site-association` either.
 *
 * `WWW_REDIRECT=on` moves that redirect here, where it can leave those
 * endpoints alone: both addresses are served without a redirect at the host,
 * pages go to `NEXT_PUBLIC_SITE_URL`, and /mcp answers on both
 * (docs/MCP.md → With and without www). It is opt-in because the app can't
 * see the host's own redirects: one pointing the other way would loop.
 *
 * Pure, so it is unit-testable.
 */

/** Endpoints other software calls, with a token or without following redirects. */
export function answersOnEveryHost(pathname: string): boolean {
  return (
    pathname === "/mcp" ||
    pathname.startsWith("/mcp/") ||
    pathname.startsWith("/.well-known/") ||
    pathname === "/oauth/register" ||
    pathname === "/oauth/token" ||
    pathname === "/oauth/revoke"
  );
}

const withoutWww = (host: string) => host.replace(/^www\./, "");

/**
 * Where to send this request, or null to serve it here. Only the `www` twin of
 * the site's own host is redirected: any other host the app answers on (a
 * subdomain, a preview deployment) is left as it is.
 */
export function wwwRedirectTarget(opts: {
  enabled: boolean;
  /** `NEXT_PUBLIC_SITE_URL`: the main address. Unset = never redirect. */
  siteUrl: string | undefined;
  headers: Pick<Headers, "get">;
  pathname: string;
  search: string;
}): string | null {
  if (!opts.enabled || !opts.siteUrl || answersOnEveryHost(opts.pathname)) {
    return null;
  }
  let site: URL;
  let here: URL;
  try {
    site = new URL(opts.siteUrl);
    here = new URL(requestOrigin(opts.headers, site.origin));
  } catch {
    return null;
  }
  if (here.host === site.host) return null;
  if (withoutWww(here.host) !== withoutWww(site.host)) return null;
  return `${site.origin}${opts.pathname}${opts.search}`;
}
