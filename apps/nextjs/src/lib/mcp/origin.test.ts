import { describe, expect, it } from "vitest";

import { requestOrigin } from "./origin";

const h = (init: Record<string, string>) => new Headers(init);
const FALLBACK = "https://app-production.vercel.app";

describe("requestOrigin", () => {
  it("uses the host the client connected to, not the configured site URL", () => {
    expect(requestOrigin(h({ host: "app.example.com" }), FALLBACK)).toBe(
      "https://app.example.com",
    );
  });

  it("prefers the proxy's forwarded host and proto", () => {
    expect(
      requestOrigin(
        h({
          host: "internal:3000",
          "x-forwarded-host": "app.example.com",
          "x-forwarded-proto": "https",
        }),
        FALLBACK,
      ),
    ).toBe("https://app.example.com");
  });

  it("takes the first value of a multi-hop forwarded header", () => {
    expect(
      requestOrigin(
        h({
          "x-forwarded-host": "app.example.com, edge.internal",
          "x-forwarded-proto": "https, http",
        }),
        FALLBACK,
      ),
    ).toBe("https://app.example.com");
  });

  it("falls back to the request URL's protocol", () => {
    expect(
      requestOrigin(h({ host: "app.example.com" }), FALLBACK, "http://x/mcp"),
    ).toBe("http://app.example.com");
  });

  it("defaults to http for localhost and keeps the port", () => {
    expect(requestOrigin(h({ host: "localhost:3000" }), FALLBACK)).toBe(
      "http://localhost:3000",
    );
  });

  it("falls back to the site URL without a usable host", () => {
    expect(requestOrigin(h({}), FALLBACK)).toBe(FALLBACK);
    expect(requestOrigin(h({ host: "evil.com/x?y" }), FALLBACK)).toBe(FALLBACK);
    expect(requestOrigin(h({ host: "a b" }), FALLBACK)).toBe(FALLBACK);
  });
});
