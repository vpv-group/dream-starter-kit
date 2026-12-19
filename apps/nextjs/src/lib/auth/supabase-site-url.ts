/**
 * Supabase's Site URL against this app's own URL.
 *
 * Every Supabase auth email links to `{{ .SiteURL }}/confirm-email` or
 * `{{ .SiteURL }}/accept-invite` (supabase/templates), so the project's Site
 * URL (Authentication → URL Configuration) must be the origin this app is
 * served from. A common way to get it wrong: the app runs on a subdomain
 * (app.example.com) while a marketing site sharing the same Supabase project
 * is on the root domain (example.com or www.example.com), and the Site URL
 * points at the marketing site. Every emailed link then opens a page that site
 * doesn't have (a 404).
 *
 * Supabase doesn't expose its Site URL to the app, but GoTrue sends an
 * invalid verify link to it: `GET /auth/v1/verify` with a token that can't
 * exist answers 303 to `<Site URL>#error=…`. That request changes nothing
 * (no user, no token, no email), so it is safe to make on every check.
 */

/** A token no account can hold, so verify always fails without side effects. */
const PROBE_TOKEN = "dream-site-url-check";

/**
 * The project's Site URL, read from the redirect of a verify request that
 * must fail. Null when Supabase doesn't answer that way.
 */
export async function readSupabaseSiteUrl(
  supabaseUrl: string,
  anonKey: string,
  doFetch: typeof fetch = fetch,
): Promise<string | null> {
  const url = new URL(`${supabaseUrl.replace(/\/+$/, "")}/auth/v1/verify`);
  url.searchParams.set("type", "signup");
  url.searchParams.set("token", PROBE_TOKEN);
  const res = await doFetch(url, {
    headers: { apikey: anonKey },
    redirect: "manual",
    cache: "no-store",
  });
  const location = res.headers.get("location");
  if (res.status < 300 || res.status >= 400 || !location) return null;
  const siteUrl = location.split("#")[0]?.split("?")[0] ?? "";
  try {
    return new URL(siteUrl).toString();
  } catch {
    return null;
  }
}

export type SiteUrlComparison =
  | { ok: true }
  | {
      ok: false;
      /**
       * `other-site`: another host on the same domain (the root domain, www,
       * or a sibling subdomain), the shared-project case.
       * `other-domain`: an unrelated host. `scheme`: http vs https.
       */
      reason: "other-site" | "other-domain" | "scheme";
      supabaseHost: string;
      appHost: string;
      message: string;
    };

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** `host:port`, lowercased, with loopback names treated as one. */
function hostKey(u: URL): string {
  const name = LOOPBACK.has(u.hostname) ? "localhost" : u.hostname;
  return u.port ? `${name}:${u.port}` : name;
}

/**
 * The domain two hosts share, when one is the other's parent or both sit
 * under the same parent (www.example.com and app.example.com → example.com).
 * Null when they don't. A plain label comparison: it doesn't know public
 * suffixes, which only makes `other-domain` hosts on a shared suffix (two
 * *.vercel.app apps) read as `other-site`; the advice is the same.
 */
function sharedDomain(a: string, b: string): string | null {
  const la = a.split(".").reverse();
  const lb = b.split(".").reverse();
  const shared: string[] = [];
  for (let i = 0; i < Math.min(la.length, lb.length) && la[i] === lb[i]; i++) {
    shared.unshift(la[i] ?? "");
  }
  return shared.length >= 2 ? shared.join(".") : null;
}

/**
 * Whether emailed links built from `supabaseSiteUrl` land on this app
 * (`appUrl`, from `getSiteUrl()`). Only the origin matters: the templates
 * add the path.
 */
export function compareSiteUrl(
  supabaseSiteUrl: string,
  appUrl: string,
): SiteUrlComparison {
  let site: URL;
  let app: URL;
  try {
    site = new URL(supabaseSiteUrl);
    app = new URL(appUrl);
  } catch {
    return { ok: true }; // nothing to compare; another check reports it
  }
  const supabaseHost = hostKey(site);
  const appHost = hostKey(app);
  const fix = `Set Site URL to ${app.origin} in Supabase → Authentication → URL Configuration.`;
  if (supabaseHost !== appHost) {
    const domain = sharedDomain(site.hostname, app.hostname);
    if (domain) {
      return {
        ok: false,
        reason: "other-site",
        supabaseHost,
        appHost,
        message:
          `Supabase's Site URL is ${supabaseHost}, but this app runs on ${appHost}. ` +
          `Sign-in, confirmation and invite emails link to ${supabaseHost}, ` +
          `which doesn't have those pages. ${fix} If another site on ` +
          `${domain} shares this Supabase project, add its URL to Redirect ` +
          `URLs instead.`,
      };
    }
    return {
      ok: false,
      reason: "other-domain",
      supabaseHost,
      appHost,
      message:
        `Supabase's Site URL is ${supabaseHost}, but this app runs on ${appHost}. ` +
        `Emailed sign-in and invite links open the wrong site. ${fix}`,
    };
  }
  if (site.protocol !== app.protocol && !LOOPBACK.has(app.hostname)) {
    return {
      ok: false,
      reason: "scheme",
      supabaseHost,
      appHost,
      message: `Supabase's Site URL uses ${site.protocol.replace(":", "")}, this app ${app.protocol.replace(":", "")}. ${fix}`,
    };
  }
  return { ok: true };
}
