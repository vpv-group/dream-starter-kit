import { describe, expect, it } from "vitest";

import {
  DENY_FRAMING_HEADERS,
  mustNotBeFramed,
  routePatternMatches,
} from "./no-frame";

describe("routePatternMatches", () => {
  it("matches static paths exactly, ignoring trailing slashes", () => {
    expect(routePatternMatches("/a/crm/invite", "/a/crm/invite")).toBe(true);
    expect(routePatternMatches("/a/crm/invite", "/a/crm/invite/")).toBe(true);
    expect(routePatternMatches("/a/crm/invite", "/a/crm")).toBe(false);
    expect(routePatternMatches("/a/crm/invite", "/a/crm/invite/x")).toBe(false);
    expect(routePatternMatches("/a/crm/invite", "/a/crm/invites")).toBe(false);
  });

  it("matches one segment for [param]", () => {
    expect(routePatternMatches("/a/x/accept/[token]", "/a/x/accept/abc")).toBe(
      true,
    );
    expect(routePatternMatches("/a/x/accept/[token]", "/a/x/accept")).toBe(
      false,
    );
    expect(
      routePatternMatches("/a/x/accept/[token]", "/a/x/accept/abc/more"),
    ).toBe(false);
  });

  it("matches catch-all and optional catch-all segments", () => {
    expect(routePatternMatches("/a/x/[...rest]", "/a/x/1/2")).toBe(true);
    expect(routePatternMatches("/a/x/[...rest]", "/a/x")).toBe(false);
    expect(routePatternMatches("/a/x/[[...rest]]", "/a/x")).toBe(true);
    expect(routePatternMatches("/a/x/[[...rest]]", "/a/x/1/2")).toBe(true);
  });

  it("ignores route groups in a pattern", () => {
    expect(routePatternMatches("/(app)/a/x", "/a/x")).toBe(true);
  });
});

describe("mustNotBeFramed", () => {
  it("always covers the kit's MCP approval screen", () => {
    expect(mustNotBeFramed("/oauth/consent", [])).toBe(true);
    expect(mustNotBeFramed("/oauth/authorize", [])).toBe(false);
  });

  it("covers the pages modules mark noFrame, and nothing else", () => {
    const patterns = ["/a/portal/consent", "/join/[code]"];
    expect(mustNotBeFramed("/a/portal/consent", patterns)).toBe(true);
    expect(mustNotBeFramed("/join/abc123", patterns)).toBe(true);
    expect(mustNotBeFramed("/a/portal", patterns)).toBe(false);
    expect(mustNotBeFramed("/join", patterns)).toBe(false);
  });

  it("denies framing with both headers", () => {
    expect(DENY_FRAMING_HEADERS).toEqual({
      "Content-Security-Policy": "frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
    });
  });
});
