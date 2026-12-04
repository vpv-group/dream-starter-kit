/**
 * The origin an MCP client reached us on. The OAuth identifiers (token `iss`
 * and `aud`, the `resource` in discovery metadata, the `WWW-Authenticate`
 * pointer) must name exactly the URL the client connected to, or the client
 * rejects the metadata and never gets to sign in. `getSiteUrl()` can't promise
 * that: on a custom subdomain (https://app.example.com) it resolves to
 * NEXT_PUBLIC_SITE_URL, or else to Vercel's production domain, which can be a
 * different host (the shortest custom domain, or *.vercel.app).
 *
 * So the MCP surface derives its origin from the request (the proxy's
 * forwarded host first), and only falls back to the configured site URL when
 * the request carries no host. Tokens stay bound to the host that issued
 * them: one minted for host A fails verification on host B.
 */

const first = (value: string | null): string | undefined =>
  value
    ?.split(",")
    .map((v) => v.trim())
    .find((v) => v.length > 0);

const HOST_RE = /^[a-z0-9.-]+(:\d{1,5})?$|^\[[0-9a-f:]+\](:\d{1,5})?$/i;

export function requestOrigin(
  headers: Pick<Headers, "get">,
  fallbackOrigin: string,
  requestUrl?: string,
): string {
  const host =
    first(headers.get("x-forwarded-host")) ?? first(headers.get("host"));
  if (!host || !HOST_RE.test(host)) return fallbackOrigin;

  const forwardedProto = first(headers.get("x-forwarded-proto"))?.toLowerCase();
  let proto: string | undefined;
  if (forwardedProto === "http" || forwardedProto === "https") {
    proto = forwardedProto;
  } else if (requestUrl) {
    try {
      const p = new URL(requestUrl).protocol;
      if (p === "http:" || p === "https:") proto = p.slice(0, -1);
    } catch {
      // fall through to the default below
    }
  }
  const hostname = host.replace(/:\d+$/, "").toLowerCase();
  const local =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]";
  return `${proto ?? (local ? "http" : "https")}://${host}`;
}
