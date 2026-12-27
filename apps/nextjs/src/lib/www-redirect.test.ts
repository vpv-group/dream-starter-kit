import { describe, expect, it } from "vitest";

import { wwwRedirectTarget } from "./www-redirect";

const target = (
  host: string,
  pathname: string,
  opts: { siteUrl?: string; enabled?: boolean; search?: string } = {},
) =>
  wwwRedirectTarget({
    enabled: opts.enabled ?? true,
    siteUrl: "siteUrl" in opts ? opts.siteUrl : "https://www.example.com",
    headers: new Headers({ host }),
    pathname,
    search: opts.search ?? "",
  });

describe("wwwRedirectTarget", () => {
  it("sends pages to the main address, path and query kept", () => {
    expect(target("example.com", "/pricing", { search: "?a=1" })).toBe(
      "https://www.example.com/pricing?a=1",
    );
    expect(
      target("www.example.com", "/", { siteUrl: "https://example.com" }),
    ).toBe("https://example.com/");
  });

  it("sends the sign-in part of a connection there too, where the session is", () => {
    expect(
      target("example.com", "/oauth/authorize", { search: "?client_id=x" }),
    ).toBe("https://www.example.com/oauth/authorize?client_id=x");
  });

  it.each([
    "/mcp",
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/mcp",
    "/.well-known/oauth-authorization-server",
    "/.well-known/apple-app-site-association",
    "/oauth/register",
    "/oauth/token",
    "/oauth/revoke",
  ])("answers %s on both addresses", (pathname) => {
    expect(target("example.com", pathname)).toBeNull();
  });

  it("never redirects the main address", () => {
    expect(target("www.example.com", "/pricing")).toBeNull();
  });

  it("leaves other hosts alone: subdomains, previews, look-alikes", () => {
    for (const host of [
      "app.example.com",
      "my-app-git-x.vercel.app",
      "www.example.com.evil.test",
    ]) {
      expect(target(host, "/pricing")).toBeNull();
    }
    // A site that lives on a subdomain ignores the domain above it.
    expect(
      target("example.com", "/pricing", { siteUrl: "https://app.example.com" }),
    ).toBeNull();
  });

  it("stays on the main address for a path that looks like a host", () => {
    expect(target("example.com", "//evil.test/x")).toBe(
      "https://www.example.com//evil.test/x",
    );
  });

  it("does nothing unless turned on with a site URL", () => {
    expect(target("example.com", "/pricing", { enabled: false })).toBeNull();
    expect(
      target("example.com", "/pricing", { siteUrl: undefined }),
    ).toBeNull();
  });
});
