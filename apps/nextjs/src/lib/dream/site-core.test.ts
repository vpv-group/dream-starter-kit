import { describe, expect, it, vi } from "vitest";

import type { DreamSiteState, SiteSyncDeps } from "./site-core";
import {
  buildSiteReport,
  DAY_MS,
  peopleFromUsers,
  publicDomain,
  registrationSkipReason,
  registryDetailsFromReply,
  siteEnvironment,
  siteKindSchema,
  siteReportSchema,
  syncSite,
} from "./site-core";

const REGISTRY = "https://registry.test/api/mod/modules/v1";
const KEY = "dream_lk_SITEKEYSITEKEYSITEKEYSITEKEYSITEKEY1234";
const NOW = Date.UTC(2026, 10, 22, 12);

interface Call {
  url: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}

/** A fake registry; `replies[path]` answers each endpoint (default 200). */
function fakeRegistry(
  replies: Record<string, { status: number; body: unknown }> = {},
  saved?: () => DreamSiteState,
) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn((url: string, init?: RequestInit) => {
    const body = JSON.parse(
      typeof init?.body === "string" ? init.body : "{}",
    ) as Record<string, unknown>;
    calls.push({
      url,
      body,
      headers: init?.headers as Record<string, string>,
    });
    const path = url.slice(REGISTRY.length);
    if (path === "/sites/register" && saved) {
      // The registry checks the nonce the site is serving right now.
      const challenge = body.challenge as { nonce: string };
      expect(saved().nonce).toBe(challenge.nonce);
    }
    const reply = replies[path] ?? {
      status: 200,
      body:
        path === "/sites/challenge"
          ? {
              domain: body.domain,
              nonce: "n-123",
              expiresAt: 1,
              signature: "s",
            }
          : path === "/sites/register"
            ? { licenseKey: KEY, keyPrefix: "dream_lk_SITE" }
            : { ok: true },
    };
    return Promise.resolve(
      new Response(JSON.stringify(reply.body), { status: reply.status }),
    );
  });
  return { calls, fetchImpl: fetchImpl as unknown as typeof fetch };
}

function makeDeps(
  overrides: Partial<SiteSyncDeps> = {},
  initial: DreamSiteState = {},
) {
  let state: DreamSiteState = { ...initial };
  const registry = fakeRegistry(
    (overrides as { replies?: never }).replies,
    () => state,
  );
  const deps: SiteSyncDeps = {
    registry: REGISTRY,
    domain: "app.acme.com",
    telemetry: true,
    kitVersion: "2.1.0",
    repo: "acme/app",
    people: () =>
      Promise.resolve({
        owner: "founder@acme.com",
        staff: [
          { email: "admin@acme.com", admin: true },
          { email: "editor@acme.com", admin: false },
        ],
      }),
    load: () => Promise.resolve(state),
    save: (patch) => {
      state = { ...state, ...patch };
      return Promise.resolve();
    },
    fetchImpl: registry.fetchImpl,
    now: () => NOW,
    ...overrides,
  };
  return { deps, calls: registry.calls, state: () => state };
}

describe("publicDomain", () => {
  it("keeps public hosts", () => {
    expect(publicDomain("https://App.Acme.com/")).toBe("app.acme.com");
    expect(publicDomain("https://my-app.vercel.app")).toBe("my-app.vercel.app");
  });
  it("drops local and private hosts", () => {
    for (const url of [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://[::1]:3000",
      "http://kit.local",
      "http://app.localhost",
      "not a url",
    ]) {
      expect(publicDomain(url), url).toBeNull();
    }
  });
});

describe("registrationSkipReason", () => {
  const base = { telemetry: true, domain: "app.acme.com" };
  it("goes ahead in production, development and off Vercel", () => {
    for (const vercelEnv of ["production", "development", undefined, null]) {
      expect(
        registrationSkipReason({ ...base, vercelEnv }),
        String(vercelEnv),
      ).toBeNull();
    }
  });
  it("never registers a Vercel preview, even on a public domain", () => {
    expect(registrationSkipReason({ ...base, vercelEnv: "preview" })).toBe(
      "preview",
    );
    expect(
      registrationSkipReason({
        ...base,
        domain: "app-git-feature-acme.vercel.app",
        vercelEnv: "preview",
      }),
    ).toBe("preview");
  });
  it("keeps a production *.vercel.app host (a new project's URL)", () => {
    expect(
      registrationSkipReason({
        ...base,
        domain: "my-app.vercel.app",
        vercelEnv: "production",
      }),
    ).toBeNull();
  });
  it("opting out wins; no public domain still skips", () => {
    expect(
      registrationSkipReason({
        ...base,
        telemetry: false,
        vercelEnv: "preview",
      }),
    ).toBe("opted_out");
    expect(
      registrationSkipReason({
        ...base,
        domain: null,
        vercelEnv: "production",
      }),
    ).toBe("no_public_domain");
  });
});

describe("syncSite", () => {
  it("a Vercel preview sends nothing and touches no state", async () => {
    const save = vi.fn(() => Promise.resolve());
    const load = vi.fn(() => Promise.resolve({}));
    // A preview sharing the production database sees the production key.
    const { deps, calls } = makeDeps(
      { vercelEnv: "preview", domain: "app-git-x-acme.vercel.app", save, load },
      { licenseKey: KEY, domain: "app.acme.com" },
    );
    expect(await syncSite(deps, { force: true })).toEqual({
      status: "skipped",
      reason: "preview",
    });
    expect(calls).toHaveLength(0);
    expect(load).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("production and development behave as before", async () => {
    for (const vercelEnv of ["production", "development", null]) {
      const { deps } = makeDeps({ vercelEnv });
      expect(
        (await syncSite(deps, { force: true })).status,
        String(vercelEnv),
      ).toBe("registered");
    }
  });

  it("registers: challenge → serve nonce → register → store the key", async () => {
    const { deps, calls, state } = makeDeps();
    const result = await syncSite(deps, { force: true });
    expect(result).toEqual({
      status: "registered",
      keyPrefix: "dream_lk_SITE",
    });
    expect(calls.map((c) => c.url.slice(REGISTRY.length))).toEqual([
      "/sites/challenge",
      "/sites/register",
    ]);
    const { challenge, ...report } = calls[1]?.body ?? {};
    expect(challenge).toMatchObject({ nonce: "n-123" });
    expect(report).toEqual({
      domain: "app.acme.com",
      environment: "production",
      kitVersion: "2.1.0",
      repo: "acme/app",
      owner: { email: "founder@acme.com" },
      staff: [
        { email: "admin@acme.com", admin: true },
        { email: "editor@acme.com", admin: false },
      ],
    });
    expect(state()).toMatchObject({
      licenseKey: KEY,
      licenseKeyPrefix: "dream_lk_SITE",
      domain: "app.acme.com",
      nonce: null,
      lastError: null,
    });
  });

  it("heartbeats with the site key once registered", async () => {
    const { deps, calls, state } = makeDeps(
      {},
      { licenseKey: KEY, domain: "app.acme.com" },
    );
    expect(await syncSite(deps)).toEqual({ status: "reported" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${REGISTRY}/sites/heartbeat`);
    expect(calls[0]?.headers["X-Dream-License-Key"]).toBe(KEY);
    // The same body as register (no challenge): the owner rides along on
    // every check-in so an owner change reaches the registry.
    expect(calls[0]?.body).toEqual({
      domain: "app.acme.com",
      environment: "production",
      kitVersion: "2.1.0",
      repo: "acme/app",
      owner: { email: "founder@acme.com" },
      staff: [
        { email: "admin@acme.com", admin: true },
        { email: "editor@acme.com", admin: false },
      ],
    });
    expect(state().lastReportedAt).toBe(new Date(NOW).toISOString());
  });

  it("re-registers when the site key was rotated (401)", async () => {
    const { deps, calls } = makeDeps(
      {
        replies: {
          "/sites/heartbeat": { status: 401, body: { code: "revoked_key" } },
        },
      } as never,
      { licenseKey: "dream_lk_OLD", domain: "app.acme.com" },
    );
    expect((await syncSite(deps)).status).toBe("registered");
    expect(calls.map((c) => c.url.slice(REGISTRY.length))).toEqual([
      "/sites/heartbeat",
      "/sites/challenge",
      "/sites/register",
    ]);
  });

  it("re-registers when the domain changed", async () => {
    const { deps, calls } = makeDeps(
      {},
      { licenseKey: KEY, domain: "old.acme.com" },
    );
    expect((await syncSite(deps)).status).toBe("registered");
    expect(calls[0]?.url).toBe(`${REGISTRY}/sites/challenge`);
  });

  it("is off with DREAM_TELEMETRY=off, on localhost, and without an owner", async () => {
    for (const [overrides, reason] of [
      [{ telemetry: false }, "opted_out"],
      [{ domain: null }, "no_public_domain"],
      [
        { people: () => Promise.resolve({ owner: null, staff: [] }) },
        "no_owner",
      ],
    ] as const) {
      const { deps, calls } = makeDeps(overrides);
      expect(await syncSite(deps, { force: true })).toEqual({
        status: "skipped",
        reason,
      });
      expect(calls).toHaveLength(0);
    }
  });

  it("throttles unless forced", async () => {
    const recent = new Date(NOW - DAY_MS / 4).toISOString();
    const { deps, calls } = makeDeps({}, { lastAttemptAt: recent });
    expect(await syncSite(deps)).toEqual({
      status: "skipped",
      reason: "throttled",
    });
    expect(calls).toHaveLength(0);
    expect((await syncSite(deps, { force: true })).status).toBe("registered");
  });

  it("never throws: registry errors land in lastError (without the key)", async () => {
    const { deps, state } = makeDeps({
      replies: {
        "/sites/register": {
          status: 503,
          body: { code: "registry_not_ready", error: "not set up" },
        },
      },
    } as never);
    const result = await syncSite(deps, { force: true });
    expect(result).toEqual({
      status: "error",
      message: "registry_not_ready: not set up",
    });
    expect(state()).toMatchObject({
      nonce: null,
      lastError: "registry_not_ready: not set up",
    });
    expect(state().licenseKey).toBeUndefined();
  });

  it("uses the registry's human message, not the repeated code", async () => {
    const { deps } = makeDeps({
      replies: {
        "/sites/register": {
          status: 502,
          body: {
            error: "server_error",
            code: "server_error",
            message: "Could not issue the site key",
          },
        },
      },
    } as never);
    expect(await syncSite(deps, { force: true })).toEqual({
      status: "error",
      message: "server_error: Could not issue the site key",
    });
  });

  it("reports an unreachable registry", async () => {
    const { deps, state } = makeDeps({
      fetchImpl: (() =>
        Promise.reject(new Error("ENOTFOUND"))) as unknown as typeof fetch,
    });
    const result = await syncSite(deps, { force: true });
    expect(result.status).toBe("error");
    expect(state().lastError).toContain("registry unreachable");
  });
});

describe("siteEnvironment", () => {
  const domain = "app.acme.com";
  it("derives it from VERCEL_ENV", () => {
    expect(siteEnvironment({ vercelEnv: "production", domain })).toBe(
      "production",
    );
    expect(siteEnvironment({ vercelEnv: "development", domain })).toBe(
      "development",
    );
    // Previews never report (registrationSkipReason); if asked, not production.
    expect(siteEnvironment({ vercelEnv: "preview", domain })).toBe(
      "development",
    );
  });
  it("off Vercel: production on a public domain, development locally", () => {
    expect(siteEnvironment({ vercelEnv: null, domain })).toBe("production");
    expect(siteEnvironment({ domain })).toBe("production");
    expect(siteEnvironment({ vercelEnv: null, domain: null })).toBe(
      "development",
    );
  });
  it("DREAM_SITE_KIND overrides it", () => {
    for (const vercelEnv of ["production", "development", null]) {
      expect(
        siteEnvironment({ siteKind: "staging", vercelEnv, domain }),
        String(vercelEnv),
      ).toBe("staging");
    }
    expect(
      siteEnvironment({
        siteKind: "development",
        vercelEnv: "production",
        domain,
      }),
    ).toBe("development");
    expect(
      siteEnvironment({
        siteKind: "production",
        vercelEnv: "development",
        domain,
      }),
    ).toBe("production");
  });
  it("the DREAM_SITE_KIND schema accepts only the three kinds", () => {
    for (const ok of ["production", "staging", "development"]) {
      expect(siteKindSchema.safeParse(ok).success, ok).toBe(true);
    }
    for (const bad of ["preview", "prod", "Staging", "", "on"]) {
      expect(siteKindSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
  it("syncSite reports the override", async () => {
    const { deps, calls } = makeDeps({
      vercelEnv: "production",
      siteKind: "staging",
    });
    await syncSite(deps, { force: true });
    expect(calls[1]?.body.environment).toBe("staging");
  });
});

describe("peopleFromUsers", () => {
  it("owner = earliest admin; staff carry the admin flag", () => {
    expect(
      peopleFromUsers([
        { email: "editor1@acme.com", roles: ["editor"] },
        { email: "founder@acme.com", roles: ["admin"] },
        { email: "admin2@acme.com", roles: ["admin"] },
        { email: null, roles: ["admin"] },
        { email: "editor2@acme.com", roles: ["editor"] },
      ]),
    ).toEqual({
      owner: "founder@acme.com",
      staff: [
        { email: "editor1@acme.com", admin: false },
        { email: "admin2@acme.com", admin: true },
        { email: "editor2@acme.com", admin: false },
      ],
    });
  });
  it("the Owner role wins over the earliest admin (an owner transfer)", () => {
    // The founder handed the Owner role to a newer account and stayed on
    // as an admin: both have the legacy "admin" role.
    expect(
      peopleFromUsers([
        { email: "founder@acme.com", role: "admin", roles: ["admin"] },
        { email: "editor@acme.com", role: "editor", roles: ["editor"] },
        { email: "new-owner@acme.com", role: "owner", roles: ["admin"] },
      ]),
    ).toEqual({
      owner: "new-owner@acme.com",
      staff: [
        { email: "founder@acme.com", admin: true },
        { email: "editor@acme.com", admin: false },
      ],
    });
  });
  it("with several owners it is the earliest; the rest are admins", () => {
    expect(
      peopleFromUsers([
        { email: "admin@acme.com", role: "admin", roles: ["admin"] },
        { email: "owner1@acme.com", role: "owner", roles: ["admin"] },
        { email: "owner2@acme.com", role: "owner", roles: ["admin"] },
      ]),
    ).toEqual({
      owner: "owner1@acme.com",
      staff: [
        { email: "admin@acme.com", admin: true },
        { email: "owner2@acme.com", admin: true },
      ],
    });
  });
  it("an owner without an email falls back to the earliest admin", () => {
    expect(
      peopleFromUsers([
        { email: "admin@acme.com", role: "admin", roles: ["admin"] },
        { email: null, role: "owner", roles: ["admin"] },
      ]).owner,
    ).toBe("admin@acme.com");
  });
  it("no admin → no owner", () => {
    expect(
      peopleFromUsers([{ email: "e@acme.com", roles: ["editor"] }]).owner,
    ).toBeNull();
  });
});

describe("SiteReport", () => {
  const input = {
    domain: "app.acme.com",
    environment: "production" as const,
    kitVersion: "2.21.8",
    repo: "acme/app",
    owner: "founder@acme.com",
    staff: [{ email: "editor@acme.com", admin: false }],
  };

  it("contains exactly the documented keys", () => {
    const report = buildSiteReport(input);
    expect(Object.keys(report).sort()).toEqual(
      ["domain", "environment", "kitVersion", "owner", "repo", "staff"].sort(),
    );
    expect(Object.keys(report.owner)).toEqual(["email"]);
    expect(Object.keys(report.staff[0] ?? {}).sort()).toEqual([
      "admin",
      "email",
    ]);
    expect(Object.keys(siteReportSchema.shape).sort()).toEqual(
      Object.keys(report).sort(),
    );
  });

  it("drops repo when unknown and caps staff", () => {
    const report = buildSiteReport({
      ...input,
      repo: null,
      staff: Array.from({ length: 250 }, (_, i) => ({
        email: `s${i}@acme.com`,
        admin: false,
      })),
    });
    expect("repo" in report).toBe(false);
    expect(report.staff).toHaveLength(200);
  });

  it("strips anything extra a caller hands it", () => {
    const report = buildSiteReport({
      ...input,
      staff: [
        {
          email: "editor@acme.com",
          admin: false,
          password: "nope",
        } as never,
      ],
    });
    expect(report.staff).toEqual([{ email: "editor@acme.com", admin: false }]);
    expect(() =>
      siteReportSchema.parse({ ...buildSiteReport(input), modules: [] }),
    ).toThrow();
  });

  it("no environment value ever appears in a register or check-in body", async () => {
    const secrets = {
      SUPABASE_SERVICE_ROLE_KEY: "sk-service-role-SECRET-1234567890",
      PAYLOAD_SECRET: "payload-SECRET-abcdefghijklmnop",
      STRIPE_SECRET_KEY: "sk_test_SECRET_qwertyuiopasdfgh",
      MCP_JWT_SECRET: "mcp-SECRET-zxcvbnmlkjhgfdsa",
    };
    for (const [k, v] of Object.entries(secrets)) vi.stubEnv(k, v);
    try {
      // This test checks raw process.env on purpose: every value in it.
      // eslint-disable-next-line no-restricted-properties
      const values = Object.values(process.env).filter(
        (v): v is string => typeof v === "string" && v.length >= 12,
      );
      for (const initial of [{}, { licenseKey: KEY, domain: "app.acme.com" }]) {
        const { deps, calls } = makeDeps({}, initial);
        await syncSite(deps, { force: true });
        expect(calls.length).toBeGreaterThan(0);
        for (const call of calls) {
          const body = JSON.stringify(call.body);
          for (const value of values) {
            expect(body.includes(value), "an env value leaked").toBe(false);
          }
          // The license key is only ever a header.
          expect(body).not.toContain(KEY);
        }
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("an older registry's reply (no new fields, extra unknown ones) still works", async () => {
    const { deps, state } = makeDeps({
      replies: {
        "/sites/register": {
          status: 200,
          body: {
            licenseKey: KEY,
            keyPrefix: "dream_lk_SITE",
            somethingNew: { kind: "staging" },
          },
        },
      },
    } as never);
    expect(await syncSite(deps, { force: true })).toEqual({
      status: "registered",
      keyPrefix: "dream_lk_SITE",
    });
    expect(state().licenseKey).toBe(KEY);
  });
});

describe("registry details (kind, license source)", () => {
  it("an older reply has none: nothing to store", () => {
    expect(registryDetailsFromReply({ ok: true })).toBeNull();
    expect(registryDetailsFromReply({ licenseKey: KEY })).toBeNull();
    expect(registryDetailsFromReply(null)).toBeNull();
    expect(registryDetailsFromReply("nope")).toBeNull();
  });

  it("reads kind, source, until and the production site", () => {
    expect(
      registryDetailsFromReply({
        kind: "staging",
        licenseSource: "assigned",
        licenseUntil: "2027-03-01",
        productionSite: { domain: "www.acme.com", extra: 1 },
        unknownField: true,
      }),
    ).toEqual({
      siteKind: "staging",
      licenseSource: "assigned",
      licenseUntil: "2027-03-01T00:00:00.000Z",
      productionDomain: "www.acme.com",
    });
  });

  it("a null source is the free license; missing fields clear", () => {
    expect(
      registryDetailsFromReply({ kind: "production", licenseSource: null }),
    ).toEqual({
      siteKind: "production",
      licenseSource: "free",
      licenseUntil: null,
      productionDomain: null,
    });
  });

  it("keeps unknown codes, drops wrong types and unsafe values", () => {
    expect(
      registryDetailsFromReply({
        kind: "preview-2",
        licenseSource: { nested: true },
        licenseUntil: "not a date",
        productionSite: { domain: "localhost" },
      }),
    ).toEqual({
      siteKind: "preview-2",
      licenseSource: null,
      licenseUntil: null,
      productionDomain: null,
    });
    expect(
      registryDetailsFromReply({ kind: "<script>", licenseSource: 42 }),
    ).toMatchObject({ siteKind: null, licenseSource: null });
  });

  it("register stores what the registry returns", async () => {
    const { deps, state } = makeDeps({
      replies: {
        "/sites/register": {
          status: 201,
          body: {
            licenseKey: KEY,
            keyPrefix: "dream_lk_SITE",
            kind: "production",
            licenseSource: "owner",
            licenseUntil: "2027-12-15T00:00:00Z",
          },
        },
      },
    } as never);
    await syncSite(deps, { force: true });
    expect(state()).toMatchObject({
      licenseKey: KEY,
      siteKind: "production",
      licenseSource: "owner",
      licenseUntil: "2027-12-15T00:00:00.000Z",
      productionDomain: null,
    });
  });

  it("the check-in stores them too, and an older reply keeps them", async () => {
    const stored = {
      licenseKey: KEY,
      domain: "app.acme.com",
      siteKind: "staging",
      licenseSource: "assigned",
      productionDomain: "www.acme.com",
    };
    const old = makeDeps({}, stored);
    await syncSite(old.deps);
    expect(old.state()).toMatchObject({
      siteKind: "staging",
      licenseSource: "assigned",
      productionDomain: "www.acme.com",
    });

    const fresh = makeDeps(
      {
        replies: {
          "/sites/heartbeat": {
            status: 200,
            body: { ok: true, kind: "production", licenseSource: null },
          },
        },
      } as never,
      stored,
    );
    expect(await syncSite(fresh.deps)).toEqual({ status: "reported" });
    expect(fresh.state()).toMatchObject({
      siteKind: "production",
      licenseSource: "free",
      productionDomain: null,
    });
  });

  it("a site that never got details has none stored", async () => {
    const { deps, state } = makeDeps();
    await syncSite(deps, { force: true });
    for (const key of [
      "siteKind",
      "licenseSource",
      "licenseUntil",
      "productionDomain",
    ]) {
      expect(state()).not.toHaveProperty(key);
    }
  });
});

/**
 * The shared contract with the registry (packages/mod-kit/contracts): the
 * report this site sends and the replies it reads must match the file the
 * registry tests against too.
 */
describe("site registry contract (packages/mod-kit/contracts)", async () => {
  interface Exchange {
    path: string;
    request: Record<string, unknown>;
    response: { status: number; body: Record<string, unknown> };
  }
  const { default: contract } =
    (await import("../../../../../packages/mod-kit/contracts/site-registry.json")) as unknown as {
      default: { register: Exchange; heartbeat: Exchange };
    };

  it("the documented requests are valid site reports", () => {
    const { challenge, ...report } = contract.register.request;
    expect(challenge).toBeTruthy();
    expect(siteReportSchema.safeParse(report).success).toBe(true);
    expect(siteReportSchema.safeParse(contract.heartbeat.request).success).toBe(
      true,
    );
  });

  it("reads the registration reply: production on the free license", () => {
    expect(registryDetailsFromReply(contract.register.response.body)).toEqual({
      siteKind: "production",
      licenseSource: "free",
      licenseUntil: null,
      productionDomain: null,
    });
  });

  it("reads the check-in reply: staging on the owner's plan", () => {
    expect(registryDetailsFromReply(contract.heartbeat.response.body)).toEqual({
      siteKind: "staging",
      licenseSource: "owner",
      licenseUntil: null,
      productionDomain: "app.example.com",
    });
  });

  it("sync posts to the documented paths and stores the replies", async () => {
    const { deps, state, calls } = makeDeps({
      replies: {
        [contract.register.path]: {
          status: contract.register.response.status,
          body: contract.register.response.body,
        },
      },
    } as never);
    await syncSite(deps, { force: true });
    expect(calls.map((c) => c.url.slice(REGISTRY.length))).toEqual([
      "/sites/challenge",
      contract.register.path,
    ]);
    expect(state()).toMatchObject({
      licenseKey: contract.register.response.body.licenseKey,
      siteKind: "production",
      licenseSource: "free",
    });

    const checkIn = makeDeps(
      {
        replies: {
          [contract.heartbeat.path]: {
            status: contract.heartbeat.response.status,
            body: contract.heartbeat.response.body,
          },
        },
      } as never,
      { licenseKey: KEY, domain: "app.acme.com" },
    );
    expect(await syncSite(checkIn.deps)).toEqual({ status: "reported" });
    expect(checkIn.calls.map((c) => c.url.slice(REGISTRY.length))).toEqual([
      contract.heartbeat.path,
    ]);
    expect(checkIn.state()).toMatchObject({
      siteKind: "staging",
      licenseSource: "owner",
      productionDomain: "app.example.com",
    });
  });
});
