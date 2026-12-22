/**
 * Pages that must never be shown inside a frame, on any site (this one
 * included): a page where one click grants something, so a hostile page
 * can't overlay it and trick a person into clicking (clickjacking).
 *
 * The kit's own (the MCP approval screen) plus every module web page marked
 * `noFrame` in its manifest (`modNoFramePaths`, generated). proxy.ts calls
 * `mustNotBeFramed` and sets `DENY_FRAMING_HEADERS` on the response. Pure,
 * so it unit-tests without Next.js.
 */

/** The kit's own pages that must never be framed. */
export const KIT_NO_FRAME_PATHS = ["/oauth/consent"] as const;

/** Both headers: CSP for current browsers, X-Frame-Options for older ones. */
export const DENY_FRAMING_HEADERS = {
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
} as const;

const segments = (path: string) =>
  path
    .split("/")
    .filter((s) => s !== "")
    // Route groups, e.g. "(app)", aren't in the URL.
    .filter((s) => !/^\(.+\)$/.test(s));

/**
 * Whether a URL path matches a route pattern in Next.js segment syntax:
 * `[id]` is one segment, `[...rest]` one or more, `[[...rest]]` zero or
 * more. Trailing slashes don't matter.
 */
export function routePatternMatches(
  pattern: string,
  pathname: string,
): boolean {
  const want = segments(pattern);
  const got = segments(pathname);
  for (let i = 0; i < want.length; i++) {
    const w = want[i] ?? "";
    if (/^\[\[\.\.\..+\]\]$/.test(w)) return true;
    if (/^\[\.\.\..+\]$/.test(w)) return got.length > i;
    const g = got[i];
    if (g === undefined) return false;
    if (/^\[.+\]$/.test(w)) continue;
    if (w !== g) return false;
  }
  return got.length === want.length;
}

/** Whether `pathname` must never be framed. */
export function mustNotBeFramed(
  pathname: string,
  modulePatterns: readonly string[],
): boolean {
  return [...KIT_NO_FRAME_PATHS, ...modulePatterns].some((p) =>
    routePatternMatches(p, pathname),
  );
}
