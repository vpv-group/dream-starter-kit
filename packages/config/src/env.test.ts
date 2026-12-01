import { describe, expect, it } from "vitest";

import {
  isAiGatewayConfigured,
  parseClientEnv,
  parseServerEnv,
  serverEnvSchema,
} from "./env";

const validServer = {
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};

describe("serverEnvSchema", () => {
  it("accepts a minimal valid env and applies the APP_URL default", () => {
    const env = parseServerEnv(validServer);
    expect(env.SUPABASE_URL).toBe("http://127.0.0.1:54321");
    expect(env.APP_URL).toBe("http://localhost:3000");
  });

  it("fails loudly when a required variable is missing", () => {
    expect(() =>
      parseServerEnv({ ...validServer, SUPABASE_SERVICE_ROLE_KEY: undefined }),
    ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("rejects a malformed URL", () => {
    expect(() =>
      parseServerEnv({ ...validServer, SUPABASE_URL: "not-a-url" }),
    ).toThrow(/SUPABASE_URL/);
  });

  it("treats Stripe/AI keys as optional until configured", () => {
    const env = parseServerEnv(validServer);
    expect(env.STRIPE_SECRET_KEY).toBeUndefined();
    expect(env.AI_GATEWAY_API_KEY).toBeUndefined();
    expect(serverEnvSchema.safeParse(validServer).success).toBe(true);
  });
});

describe("isAiGatewayConfigured", () => {
  it("is false with neither an API key nor a Vercel OIDC token", () => {
    expect(isAiGatewayConfigured({})).toBe(false);
  });

  it("is true with an explicit AI_GATEWAY_API_KEY", () => {
    expect(isAiGatewayConfigured({ AI_GATEWAY_API_KEY: "key" })).toBe(true);
  });

  it("is true on Vercel via the injected OIDC token (no API key)", () => {
    expect(isAiGatewayConfigured({ VERCEL_OIDC_TOKEN: "oidc" })).toBe(true);
  });

  it("is true at runtime on a Vercel deployment (OIDC arrives as a request header, not an env var)", () => {
    expect(isAiGatewayConfigured({ VERCEL: "1" })).toBe(true);
  });

  // A deployed Vercel Function gets the token as a request header (exposed
  // through the @vercel/request-context global), not in process.env.
  it("is true on a deployed Vercel Function via the request's OIDC header", () => {
    const key = Symbol.for("@vercel/request-context");
    const g = globalThis as Record<symbol, unknown>;
    const headers: Record<string, string> = {};
    g[key] = { get: () => ({ headers }) };
    try {
      expect(isAiGatewayConfigured({})).toBe(false);
      headers["x-vercel-oidc-token"] = "oidc";
      expect(isAiGatewayConfigured({})).toBe(true);
    } finally {
      delete g[key];
    }
  });
});

describe("clientEnvSchema", () => {
  it("validates the client-safe subset", () => {
    const env = parseClientEnv({
      SUPABASE_URL: "https://abc.supabase.co",
      SUPABASE_ANON_KEY: "anon",
      APP_URL: "https://example.com",
    });
    expect(env.SUPABASE_ANON_KEY).toBe("anon");
  });

  it("carries the optional Turnstile site key (absent = CAPTCHA inert)", () => {
    const base = {
      SUPABASE_URL: "https://abc.supabase.co",
      SUPABASE_ANON_KEY: "anon",
      APP_URL: "https://example.com",
    };
    expect(parseClientEnv(base).TURNSTILE_SITE_KEY).toBeUndefined();
    expect(
      parseClientEnv({ ...base, TURNSTILE_SITE_KEY: "0xABC" })
        .TURNSTILE_SITE_KEY,
    ).toBe("0xABC");
  });

  it("rejects a missing anon key", () => {
    expect(() =>
      parseClientEnv({
        SUPABASE_URL: "https://abc.supabase.co",
        SUPABASE_ANON_KEY: "",
        APP_URL: "https://example.com",
      }),
    ).toThrow(/SUPABASE_ANON_KEY/);
  });
});
