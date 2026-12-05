/**
 * The same-origin URL to continue to after confirming. `next` is a relative
 * path; `redirect_to` is the caller's full `emailRedirectTo` URL (the kit's
 * email_change template carries it). A `redirect_to` that points back at this
 * page (the paywall conversion's `/confirm-email?next=…`) is unwrapped.
 *
 * Open-redirect guard: every candidate is resolved with `new URL` against this
 * origin and dropped unless it stays on it. A string check alone isn't enough
 * (browsers strip tabs/newlines, so "/\t/evil.com" is protocol-relative).
 */
export function continueTo(
  query: URLSearchParams,
  fallback: string,
  origin: string,
): string {
  const sameOrigin = (v: string | null): URL | null => {
    if (!v?.startsWith("/")) return null;
    try {
      const url = new URL(v, origin);
      return url.origin === origin ? url : null;
    } catch {
      return null;
    }
  };
  const fallbackUrl = new URL(fallback, origin);
  const pick = (): URL => {
    const next = sameOrigin(query.get("next"));
    if (next) return next;
    const redirectTo = query.get("redirect_to");
    if (!redirectTo) return fallbackUrl;
    let url: URL;
    try {
      url = new URL(redirectTo, origin);
    } catch {
      return fallbackUrl;
    }
    if (url.origin !== origin) return fallbackUrl;
    if (url.pathname !== "/confirm-email") return url;
    return sameOrigin(url.searchParams.get("next")) ?? fallbackUrl;
  };
  const target = pick();
  // Rebuild from the trusted origin so only path/query/hash are carried over.
  return origin + target.pathname + target.search + target.hash;
}
