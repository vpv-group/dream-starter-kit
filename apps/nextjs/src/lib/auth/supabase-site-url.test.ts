import { describe, expect, it } from "vitest";

import { compareSiteUrl, readSupabaseSiteUrl } from "./supabase-site-url";

describe("compareSiteUrl", () => {
  it("accepts the app's own origin, with or without a trailing slash", () => {
    expect(
      compareSiteUrl("https://app.example.com/", "https://app.example.com"),
    ).toEqual({ ok: true });
    expect(
      compareSiteUrl("https://example.com", "https://example.com"),
    ).toEqual({ ok: true });
  });

  it("treats local loopback names as one host", () => {
    expect(
      compareSiteUrl("http://127.0.0.1:3000", "http://localhost:3000"),
    ).toEqual({ ok: true });
  });

  it("flags a marketing site on the root domain when the app is on a subdomain", () => {
    const result = compareSiteUrl(
      "https://www.example.com/",
      "https://app.example.com",
    );
    expect(result).toMatchObject({
      ok: false,
      reason: "other-site",
      supabaseHost: "www.example.com",
      appHost: "app.example.com",
    });
    expect(!result.ok && result.message).toContain(
      "Set Site URL to https://app.example.com",
    );
    expect(
      compareSiteUrl("https://example.com", "https://app.example.com"),
    ).toMatchObject({ ok: false, reason: "other-site" });
  });

  it("flags a subdomain when the app is on the root domain", () => {
    expect(
      compareSiteUrl("https://app.example.com", "https://example.com"),
    ).toMatchObject({ ok: false, reason: "other-site" });
  });

  it("flags an unrelated host and a different port", () => {
    expect(
      compareSiteUrl("https://other.dev", "https://app.example.com"),
    ).toMatchObject({ ok: false, reason: "other-domain" });
    expect(
      compareSiteUrl("http://localhost:3001", "http://localhost:3000"),
    ).toMatchObject({ ok: false });
  });

  it("flags http vs https on a public host only", () => {
    expect(
      compareSiteUrl("http://app.example.com", "https://app.example.com"),
    ).toMatchObject({ ok: false, reason: "scheme" });
    expect(
      compareSiteUrl("https://localhost:3000", "http://localhost:3000"),
    ).toEqual({ ok: true });
  });
});

describe("readSupabaseSiteUrl", () => {
  const answer = (status: number, location?: string) =>
    (() =>
      Promise.resolve(
        new Response(null, {
          status,
          headers: location ? { location } : {},
        }),
      )) as unknown as typeof fetch;

  it("reads the origin GoTrue redirects a failed verify to", async () => {
    expect(
      await readSupabaseSiteUrl(
        "https://ref.supabase.co",
        "anon",
        answer(
          303,
          "https://www.example.com/#error=access_denied&error_code=otp_expired",
        ),
      ),
    ).toBe("https://www.example.com/");
  });

  it("sends a verify request with a token no account holds", async () => {
    let seen: URL | null = null;
    const doFetch = ((input: URL) => {
      seen = input;
      return Promise.resolve(
        new Response(null, {
          status: 303,
          headers: { location: "http://localhost:3000#error=x" },
        }),
      );
    }) as unknown as typeof fetch;
    await readSupabaseSiteUrl("http://127.0.0.1:54321/", "anon", doFetch);
    expect(String(seen)).toBe(
      "http://127.0.0.1:54321/auth/v1/verify?type=signup&token=dream-site-url-check",
    );
  });

  it("is null when Supabase answers any other way", async () => {
    expect(
      await readSupabaseSiteUrl("https://ref.supabase.co", "a", answer(200)),
    ).toBeNull();
    expect(
      await readSupabaseSiteUrl("https://ref.supabase.co", "a", answer(303)),
    ).toBeNull();
  });
});
