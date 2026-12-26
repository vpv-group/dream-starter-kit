import { describe, expect, it, vi } from "vitest";

import { DEFAULT_AI_MODEL, DEFAULT_IMAGE_MODEL } from "@acme/config";

import type { ConnectionContext, ConnectionDef } from "./catalog";
import type { ConnectionCard } from "./types";
import type { UpdatesState } from "~/lib/mod/updates-core";
import { compareSiteUrl } from "~/lib/auth/supabase-site-url";
import {
  availableDefs,
  buildCards,
  checkConnection,
  connectorDefs,
  declaredDefs,
  hostOf,
  KIT_CONNECTIONS,
  supabaseProjectRef,
  toCard,
  TURNSTILE_SITEVERIFY_URL,
} from "./catalog";
import {
  CATEGORY_LABEL,
  connectionAlerts,
  needsAttention,
  summarize,
  summaryLine,
} from "./types";

/** Values no card may ever show. */
const SECRETS = {
  AI_GATEWAY_API_KEY: "vck_secret_value_1",
  SUPABASE_SERVICE_ROLE_KEY: "service_secret_value_2",
  SMTP_PASS: "smtp_secret_value_3",
  S3_SECRET_ACCESS_KEY: "s3_secret_value_4",
  S3_ACCESS_KEY_ID: "s3_id_secret_value_5",
  CRON_SECRET: "cron_secret_value_6",
  MCP_JWT_SECRET: "mcp_secret_value_7",
  MODULE_API_KEY: "module_secret_value_8",
  TURNSTILE_SECRET_KEY: "turnstile_secret_value_10",
  PAYLOAD_DATABASE_URL:
    "postgresql://user:db_password_value_9@db.example.test:6543/postgres",
};

const registryOk: UpdatesState = {
  status: "ok",
  connected: true,
  repo: "acme/app",
  brokerConfigured: true,
  backendConfigured: true,
  canConfigureBackend: true,
  settings: { autoUpdate: true, autoMerge: true, soakDays: 0 },
} as unknown as UpdatesState;

function makeCtx(
  vars: Record<string, string> = {},
  over: Partial<ConnectionContext> = {},
): ConnectionContext {
  return {
    env: (name) => vars[name],
    fetch: vi.fn(() => Promise.resolve(new Response(null, { status: 403 }))),
    environment: "development",
    supabase: { url: "http://127.0.0.1:54321", configured: true },
    registry: () => Promise.resolve(registryOk),
    dreamSite: () => Promise.resolve({}),
    authSettings: () =>
      Promise.resolve({ methods: { password: true }, requireCaptcha: false }),
    supabaseAuth: () =>
      Promise.resolve({ external: { email: true }, samlEnabled: false }),
    supabaseSiteUrl: () => Promise.resolve(null),
    scheduler: () =>
      Promise.resolve({ configured: true, reachable: true, lastOkAt: null }),
    database: () => ({ status: "ok" }),
    smtpVerify: () => Promise.resolve({ ok: true }),
    storageBucket: () => Promise.resolve({ bucket: "cms-media", state: "ok" }),
    aiModels: () => Promise.resolve([DEFAULT_AI_MODEL]),
    mcp: () => Promise.resolve({ enabled: true, clients: [] }),
    pushTokens: () => Promise.resolve(null),
    connector: () => null,
    ...over,
  };
}

const kit = (id: string): ConnectionDef => {
  const def = KIT_CONNECTIONS.find((d) => d.id === id);
  if (!def) throw new Error(`no kit entry ${id}`);
  return def;
};

describe("the kit's connection catalog", () => {
  it("gives every entry an id, name, category, uses and docs, with unique ids", () => {
    const ids = new Set<string>();
    for (const def of KIT_CONNECTIONS) {
      expect(def.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(def.name.length).toBeGreaterThan(0);
      expect(Object.keys(CATEGORY_LABEL)).toContain(def.category);
      expect(def.uses.length).toBeGreaterThan(0);
      expect(def.docs.length).toBeGreaterThan(0);
      expect(ids.has(def.id)).toBe(false);
      ids.add(def.id);
    }
  });

  it("covers the PRD's v1 list", () => {
    expect(KIT_CONNECTIONS.map((d) => d.id)).toEqual(
      expect.arrayContaining([
        "dream-license",
        "supabase",
        "database",
        "vercel",
        "github",
        "jobs",
        "ai-gateway",
        "image-generation",
        "smtp",
        "auth-emails",
        "storage",
        "turnstile",
        "google",
        "apple",
        "facebook",
        "sso",
        "stripe",
        "expo-push",
        "mcp",
      ]),
    );
  });

  it("never shows a secret value, with every variable set", async () => {
    const vars = {
      ...SECRETS,
      SMTP_HOST: "smtp.example.test",
      SMTP_PORT: "465",
      S3_ENDPOINT: "https://s3.example.test",
      S3_BUCKET: "media",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key",
      EXPO_PUBLIC_EAS_PROJECT_ID: "eas-project",
    };
    const cards = await buildCards(KIT_CONNECTIONS, makeCtx(vars));
    const json = JSON.stringify(cards);
    for (const value of Object.values(SECRETS)) {
      expect(json).not.toContain(value);
    }
    expect(json).not.toContain("db_password_value_9");
    // Non-secret details still show: the database host, the SMTP host.
    expect(json).toContain("db.example.test");
    expect(json).toContain("smtp.example.test");
  });

  it("reports env-only entries as set or not set, by name", async () => {
    const off = await checkConnection(kit("smtp"), makeCtx());
    expect(off.status).toBe("not-connected");
    const on = await checkConnection(
      kit("smtp"),
      makeCtx({ SMTP_HOST: "127.0.0.1", SMTP_PORT: "54325" }),
    );
    expect(on).toMatchObject({ status: "connected" });
    expect(on.detail).toContain("127.0.0.1:54325");
  });

  it("smtp: verifies the server, and says what to fix when it refuses", async () => {
    const vars = {
      SMTP_HOST: "smtp.example.test",
      SMTP_PORT: "587",
      SMTP_USER: "mailer",
      SMTP_PASS: SECRETS.SMTP_PASS,
      SMTP_FROM_ADDRESS: "hello@example.test",
    };
    const smtpVerify = vi.fn(() => Promise.resolve({ ok: true as const }));
    expect(
      await checkConnection(kit("smtp"), makeCtx(vars, { smtpVerify })),
    ).toEqual({
      status: "connected",
      detail:
        "smtp.example.test:587 accepted the sign-in · from hello@example.test.",
    });
    expect(smtpVerify).toHaveBeenCalledTimes(1);

    const refused = (reason: "auth" | "unreachable" | "tls" | "refused") =>
      checkConnection(
        kit("smtp"),
        makeCtx(vars, {
          smtpVerify: () => Promise.resolve({ ok: false, reason }),
        }),
      );
    expect(await refused("auth")).toEqual({
      status: "error",
      detail:
        "smtp.example.test:587 refused the sign-in: check SMTP_USER and SMTP_PASS.",
    });
    expect((await refused("unreachable")).detail).toContain("didn't answer");
    expect((await refused("tls")).detail).toContain("secure connection");
    expect((await refused("refused")).status).toBe("error");

    // Nothing to verify without a host.
    const none = vi.fn();
    await checkConnection(kit("smtp"), makeCtx({}, { smtpVerify: none }));
    expect(none).not.toHaveBeenCalled();
  });

  it("shows the AI Gateway connected with the default model once its key is set", async () => {
    const none = await checkConnection(kit("ai-gateway"), makeCtx());
    expect(none.status).toBe("not-connected");
    const card = toCard(kit("ai-gateway"), none, makeCtx());
    expect(card.action).toEqual({
      type: "env",
      vars: ["AI_GATEWAY_API_KEY"],
      where: "vercel",
    });

    const set = await checkConnection(
      kit("ai-gateway"),
      makeCtx({ AI_GATEWAY_API_KEY: SECRETS.AI_GATEWAY_API_KEY }),
    );
    expect(set.status).toBe("connected");
    expect(set.detail).toContain(DEFAULT_AI_MODEL);

    const refused = await checkConnection(
      kit("ai-gateway"),
      makeCtx(
        { AI_GATEWAY_API_KEY: SECRETS.AI_GATEWAY_API_KEY },
        { aiModels: () => Promise.reject(new Error("401")) },
      ),
    );
    expect(refused.status).toBe("error");
  });

  it("calls a sign-in provider on here but off in Supabase an error", async () => {
    const ctx = makeCtx(
      {},
      {
        authSettings: () =>
          Promise.resolve({
            methods: { google: true, apple: false },
            requireCaptcha: false,
          }),
        supabaseAuth: () =>
          Promise.resolve({
            external: { google: false, apple: true },
            samlEnabled: false,
          }),
      },
    );
    expect((await checkConnection(kit("google"), ctx)).status).toBe("error");
    expect((await checkConnection(kit("apple"), ctx)).status).toBe(
      "not-connected",
    );
    expect((await checkConnection(kit("sso"), ctx)).status).toBe(
      "not-connected",
    );
  });

  it("shows GitHub's repository and who connected it", async () => {
    const state = await checkConnection(
      kit("github"),
      makeCtx(
        {},
        {
          registry: () =>
            Promise.resolve({
              ...registryOk,
              sourceBy: { connectedBy: "Owner Name", onBehalfOf: "Acme" },
            } as UpdatesState),
        },
      ),
    );
    expect(state).toMatchObject({
      status: "connected",
      connectedBy: "Owner Name",
      onBehalfOf: "Acme",
    });
    expect(state.detail).toContain("acme/app");
  });

  it("asks for the license before GitHub when the site has no key", async () => {
    const state = await checkConnection(
      kit("github"),
      makeCtx(
        {},
        {
          registry: () => Promise.resolve({ status: "no-site-key" } as never),
        },
      ),
    );
    expect(state.status).toBe("not-connected");
    expect(state.action).toEqual({
      type: "settings",
      path: "/globals/dream-site",
    });
  });

  it("follows the phone setting and Supabase's SMS provider", async () => {
    const sms = async (
      phoneSignup: "off" | "optional" | "required",
      phone: boolean,
      phoneAutoconfirm = false,
    ) =>
      checkConnection(
        kit("sms"),
        makeCtx(
          {},
          {
            authSettings: () =>
              Promise.resolve({
                methods: {},
                requireCaptcha: false,
                phoneSignup,
              }),
            supabaseAuth: () =>
              Promise.resolve({
                external: { phone },
                samlEnabled: false,
                smsProvider: "twilio",
                phoneAutoconfirm,
              }),
          },
        ),
      );
    expect((await sms("off", false)).status).toBe("not-connected");
    expect((await sms("off", true)).detail).toContain("(Twilio)");
    expect(await sms("required", true)).toEqual({
      status: "connected",
      detail: "Supabase texts codes through Twilio.",
    });
    expect((await sms("optional", false)).status).toBe("error");
    expect(await sms("optional", true, true)).toMatchObject({
      status: "error",
      detail: expect.stringContaining("without a code") as string,
    });
  });

  it("makes Turnstile required in production while anonymous sign-in is on", async () => {
    const ctx = makeCtx(
      {},
      {
        environment: "production",
        supabaseAuth: () =>
          Promise.resolve({
            external: { anonymous_users: true },
            samlEnabled: false,
          }),
      },
    );
    const state = await checkConnection(kit("turnstile"), ctx);
    const card = toCard(kit("turnstile"), state, ctx);
    expect(card).toMatchObject({ status: "not-connected", required: true });
    const dev = toCard(
      kit("turnstile"),
      await checkConnection(kit("turnstile"), makeCtx()),
      makeCtx(),
    );
    expect(dev.required).toBe(false);
  });

  it("turnstile: asks Cloudflare whether the secret is valid, when the app has it", async () => {
    const captchaOn = {
      authSettings: () =>
        Promise.resolve({ methods: { password: true }, requireCaptcha: true }),
    };
    const vars = {
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key",
      TURNSTILE_SECRET_KEY: SECRETS.TURNSTILE_SECRET_KEY,
    };
    const siteverify = (body: unknown) =>
      vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
        Promise.resolve(Response.json(body)),
      );

    // A real secret refuses a token no widget issued.
    const valid = siteverify({
      success: false,
      "error-codes": ["invalid-input-response"],
    });
    const ok = await checkConnection(
      kit("turnstile"),
      makeCtx(vars, { ...captchaOn, fetch: valid }),
    );
    expect(ok).toMatchObject({
      status: "connected",
      detail: "Captcha is on for sign-in; Cloudflare accepted the secret key.",
    });
    expect(valid).toHaveBeenCalledTimes(1);
    const [url, init] = valid.mock.calls[0] ?? [];
    expect(url).toBe(TURNSTILE_SITEVERIFY_URL);
    expect(init?.method).toBe("POST");
    const sent = new URLSearchParams(init?.body as string);
    expect(sent.get("secret")).toBe(SECRETS.TURNSTILE_SECRET_KEY);
    expect(sent.get("response")).toBeTruthy();
    expect(JSON.stringify(ok)).not.toContain(SECRETS.TURNSTILE_SECRET_KEY);

    // Cloudflare's always-pass test secret is valid too.
    expect(
      (
        await checkConnection(
          kit("turnstile"),
          makeCtx(vars, { ...captchaOn, fetch: siteverify({ success: true }) }),
        )
      ).status,
    ).toBe("connected");

    // A wrong secret.
    expect(
      await checkConnection(
        kit("turnstile"),
        makeCtx(vars, {
          ...captchaOn,
          fetch: siteverify({
            success: false,
            "error-codes": ["invalid-input-secret"],
          }),
        }),
      ),
    ).toMatchObject({
      status: "error",
      detail:
        "Cloudflare rejected TURNSTILE_SECRET_KEY: copy the secret again from Turnstile.",
    });

    // No answer: still connected, and says so.
    expect(
      (
        await checkConnection(
          kit("turnstile"),
          makeCtx(vars, {
            ...captchaOn,
            fetch: vi.fn(() => Promise.reject(new Error("offline"))),
          }),
        )
      ).detail,
    ).toContain("didn't answer");

    // The secret only in Supabase: nothing to ask.
    const none = vi.fn();
    const supabaseOnly = await checkConnection(
      kit("turnstile"),
      makeCtx(
        { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key" },
        { ...captchaOn, fetch: none },
      ),
    );
    expect(supabaseOnly.status).toBe("connected");
    expect(supabaseOnly.detail).toContain("isn't checked here");
    expect(none).not.toHaveBeenCalled();
  });

  it("resolves `production` requirements from the environment", async () => {
    const smtp = kit("smtp");
    const state = await checkConnection(smtp, makeCtx());
    expect(toCard(smtp, state, makeCtx()).required).toBe(false);
    expect(
      toCard(smtp, state, makeCtx({}, { environment: "production" })).required,
    ).toBe(true);
  });

  it("requires Vercel on production only where the site runs on Vercel", async () => {
    const vercel = kit("vercel");
    // A production site on its own host: nothing to connect, no alert.
    const selfHosted = makeCtx({}, { environment: "production" });
    const offVercel = toCard(
      vercel,
      await checkConnection(vercel, selfHosted),
      selfHosted,
    );
    expect(offVercel).toMatchObject({
      status: "not-connected",
      required: false,
      detail: "This site isn't running on Vercel.",
    });
    expect(needsAttention(offVercel)).toBe(false);
    expect(connectionAlerts([offVercel], "production")).toEqual([]);
    expect(summarize([offVercel]).requiredMissing).toBe(0);

    // The same when the registry doesn't answer at all.
    const offline = makeCtx(
      {},
      {
        environment: "production",
        registry: () => Promise.reject(new Error("offline")),
      },
    );
    expect(
      toCard(vercel, await checkConnection(vercel, offline), offline),
    ).toMatchObject({ status: "not-connected", required: false });

    // On Vercel it stays a required production connection, and connected.
    const hosted = makeCtx(
      { VERCEL_ENV: "production" },
      { environment: "production" },
    );
    expect(
      toCard(vercel, await checkConnection(vercel, hosted), hosted),
    ).toMatchObject({ status: "connected", required: true });
  });

  it("offers Stripe as an install until its connector is there", async () => {
    const missing = await checkConnection(kit("stripe"), makeCtx());
    expect(missing.status).toBe("not-installed");
    const installed = await checkConnection(
      kit("stripe"),
      makeCtx(
        {},
        {
          connector: () => ({
            slug: "billing-adapter-stripe",
            name: "Stripe Connector",
            enabled: true,
            settingsPath: "/modules/billing/stripe",
            parents: ["Billing"],
            state: () =>
              Promise.resolve({ service: "Stripe", status: "connected" }),
          }),
        },
      ),
    );
    expect(installed).toMatchObject({
      status: "connected",
      action: { type: "settings", path: "/modules/billing/stripe" },
    });
  });
});

describe("the kit's entries, status by status", () => {
  it("still cards everything when the registry is unreachable", async () => {
    const answers = [
      () =>
        Promise.resolve({
          status: "unreachable",
          message: "The registry didn't answer.",
        } as never),
      () => Promise.reject(new Error("fetch failed")),
    ];
    for (const registry of answers) {
      const onError = vi.fn();
      const ctx = makeCtx(
        { SUPABASE_SERVICE_ROLE_KEY: SECRETS.SUPABASE_SERVICE_ROLE_KEY },
        { environment: "production", registry },
      );
      const cards = await buildCards(KIT_CONNECTIONS, ctx, onError);
      expect(cards.map((c) => c.id)).toEqual(KIT_CONNECTIONS.map((d) => d.id));
      const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
      // What only the registry knows is Not Checked, never an error or a
      // missing required connection.
      const github = cards.filter((c) => c.id === "github");
      expect(github).toMatchObject([{ status: "unknown" }]);
      expect(connectionAlerts(github, "production")).toEqual([]);
      // Everything checked locally still has its real status.
      expect(byId.supabase).toMatchObject({
        status: "connected",
        detail: "Local Supabase.",
      });
      expect(byId.vercel?.status).toBe("not-connected");
      expect(byId.jobs?.status).toBe("connected");
    }
  });

  it("database: no URL, a failed setup, and the variable it came from", async () => {
    const database = kit("database");
    expect(await checkConnection(database, makeCtx())).toEqual({
      status: "not-connected",
      detail: "No database URL is set.",
    });

    const failed = await checkConnection(
      database,
      makeCtx(
        { PAYLOAD_DATABASE_URL: SECRETS.PAYLOAD_DATABASE_URL },
        {
          database: () => ({
            status: "error",
            error: { message: "permission denied for schema cms" },
          }),
        },
      ),
    );
    expect(failed.status).toBe("error");
    expect(failed.detail).toContain("permission denied for schema cms");
    expect(failed.detail).not.toContain("db_password_value_9");
    expect(
      (
        await checkConnection(
          database,
          makeCtx(
            { POSTGRES_URL: SECRETS.PAYLOAD_DATABASE_URL },
            { database: () => ({ status: "error" }) },
          ),
        )
      ).detail,
    ).toContain("see the server log");

    const derived = await checkConnection(
      database,
      makeCtx({ SUPABASE_DB_URL: SECRETS.PAYLOAD_DATABASE_URL }),
    );
    expect(derived).toEqual({
      status: "connected",
      detail: "Derived from SUPABASE_DB_URL (db.example.test:6543).",
    });
  });

  it("background jobs: not set up, unreachable, and running", async () => {
    const jobs = kit("jobs");
    const withScheduler = (
      s: Awaited<ReturnType<ConnectionContext["scheduler"]>>,
    ) => makeCtx({}, { scheduler: () => Promise.resolve(s) });

    expect(
      (
        await checkConnection(
          jobs,
          withScheduler({ configured: false, reachable: null }),
        )
      ).status,
    ).toBe("not-connected");

    const down = await checkConnection(
      jobs,
      withScheduler({
        configured: true,
        reachable: false,
        lastFailure: "HTTP 401",
      }),
    );
    expect(down).toEqual({
      status: "error",
      detail: "Supabase Cron couldn't reach the app (HTTP 401).",
    });
    // Required everywhere: a broken scheduler raises an alert.
    expect(
      connectionAlerts([toCard(jobs, down, makeCtx())], "production"),
    ).toMatchObject([{ id: "connection-jobs", severity: "critical" }]);

    const running = await checkConnection(
      jobs,
      makeCtx(
        { CRON_SECRET: SECRETS.CRON_SECRET },
        {
          scheduler: () =>
            Promise.resolve({
              configured: true,
              reachable: true,
              lastOkAt: "2026-12-01T08:30:00Z",
            }),
        },
      ),
    );
    expect(running).toEqual({
      status: "connected",
      detail: "Last ran 2026-12-01 · CRON_SECRET set.",
    });
    expect(
      (
        await checkConnection(
          jobs,
          withScheduler({ configured: true, reachable: null }),
        )
      ).detail,
    ).toBe("Scheduled · cron secret derived from the service key.");
  });

  it("storage: asks the store for the bucket, with S3 keys or Supabase", async () => {
    const storage = kit("storage");
    const s3 = {
      S3_ACCESS_KEY_ID: SECRETS.S3_ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY: SECRETS.S3_SECRET_ACCESS_KEY,
      S3_ENDPOINT: "https://s3.example.test",
      S3_BUCKET: "media",
    };
    const answer = (state: "ok" | "missing" | "denied", bucket = "media") =>
      vi.fn(() => Promise.resolve({ bucket, state }));

    const unreachable = await checkConnection(
      storage,
      makeCtx(s3, {
        storageBucket: vi.fn(() => Promise.reject(new Error("ECONNREFUSED"))),
      }),
    );
    expect(unreachable).toEqual({
      status: "error",
      detail: "The S3 endpoint s3.example.test didn't answer.",
    });

    const ok = answer("ok");
    expect(
      await checkConnection(storage, makeCtx(s3, { storageBucket: ok })),
    ).toEqual({
      status: "connected",
      detail: "Bucket media at s3.example.test.",
    });
    expect(ok).toHaveBeenCalledTimes(1);

    expect(
      await checkConnection(
        storage,
        makeCtx(s3, { storageBucket: answer("missing") }),
      ),
    ).toEqual({
      status: "error",
      detail: "Bucket media doesn't exist at s3.example.test.",
    });
    expect(
      await checkConnection(
        storage,
        makeCtx(s3, { storageBucket: answer("denied") }),
      ),
    ).toEqual({
      status: "error",
      detail: "The storage keys can't open bucket media at s3.example.test.",
    });

    // No endpoint is AWS itself.
    const { S3_ENDPOINT: _endpoint, S3_BUCKET: _bucket, ...awsKeys } = s3;
    expect(
      await checkConnection(
        storage,
        makeCtx(awsKeys, { storageBucket: answer("ok", "cms-media") }),
      ),
    ).toEqual({ status: "connected", detail: "Bucket cms-media (AWS S3)." });

    // Supabase Storage by default: the same check.
    const serviceKey = {
      SUPABASE_SERVICE_ROLE_KEY: SECRETS.SUPABASE_SERVICE_ROLE_KEY,
    };
    expect(await checkConnection(storage, makeCtx(serviceKey))).toEqual({
      status: "connected",
      detail: "Supabase Storage (default) · bucket cms-media.",
    });
    expect(
      await checkConnection(
        storage,
        makeCtx(serviceKey, { storageBucket: answer("missing", "cms-media") }),
      ),
    ).toEqual({
      status: "error",
      detail: "Bucket cms-media doesn't exist in Supabase Storage.",
    });
    expect(
      await checkConnection(
        storage,
        makeCtx(serviceKey, {
          storageBucket: vi.fn(() => Promise.reject(new Error("timeout"))),
        }),
      ),
    ).toEqual({ status: "error", detail: "Supabase Storage didn't answer." });
    expect(
      (
        await checkConnection(
          storage,
          makeCtx(serviceKey, { storageBucket: () => Promise.resolve(null) }),
        )
      ).status,
    ).toBe("not-connected");

    // Nothing set: nothing to ask.
    const none = vi.fn();
    expect(
      (await checkConnection(storage, makeCtx({}, { storageBucket: none })))
        .status,
    ).toBe("not-connected");
    expect(none).not.toHaveBeenCalled();
  });

  it("the license card: off, registered, failed and waiting", async () => {
    const license = kit("dream-license");
    const dreamSite = vi.fn(() => Promise.resolve({}));
    expect(
      await checkConnection(
        license,
        makeCtx({ DREAM_TELEMETRY: "off" }, { dreamSite }),
      ),
    ).toEqual({
      status: "disabled",
      detail: "DREAM_TELEMETRY=off: this site doesn't register.",
    });
    expect(dreamSite).not.toHaveBeenCalled();

    const registered = {
      licenseKeyPrefix: "dream_lk_SITE",
      registeredAt: "2026-11-01T00:00:00Z",
      lastReportedAt: "2026-12-01T06:00:00Z",
      // An old error doesn't matter once the site holds a key.
      lastError: "registry unreachable",
    };
    const kinds = [
      ["production", "Production"],
      ["staging", "Staging"],
      ["development", "Development"],
    ] as const;
    for (const [environment, label] of kinds) {
      expect(
        await checkConnection(
          license,
          makeCtx(
            {},
            { environment, dreamSite: () => Promise.resolve(registered) },
          ),
        ),
      ).toEqual({
        status: "connected",
        detail: `${label} · registered · last check-in 2026-12-01.`,
      });
    }

    const failed = await checkConnection(
      license,
      makeCtx(
        {},
        {
          dreamSite: () =>
            Promise.resolve({ lastError: "domain_mismatch: wrong domain" }),
        },
      ),
    );
    expect(failed).toEqual({
      status: "error",
      detail: "domain_mismatch: wrong domain",
    });
    // Optional: a failed registration shows on the page, not as an alert here
    // (the license has its own alert).
    expect(toCard(license, failed, makeCtx()).required).toBe(false);

    expect((await checkConnection(license, makeCtx())).status).toBe(
      "not-connected",
    );
  });

  it("MCP: off, on with no clients, and the clients by name", async () => {
    const mcp = kit("mcp");
    const withMcp = (enabled: boolean, clients: string[]) =>
      makeCtx({}, { mcp: () => Promise.resolve({ enabled, clients }) });

    expect(await checkConnection(mcp, withMcp(false, []))).toEqual({
      status: "disabled",
      detail: "MCP_ENABLED=off.",
    });
    expect(await checkConnection(mcp, withMcp(true, []))).toEqual({
      status: "connected",
      detail: "On; no clients connected yet.",
    });
    expect(
      (await checkConnection(mcp, withMcp(true, ["Desk App"]))).detail,
    ).toBe("1 client: Desk App.");
    expect(
      (await checkConnection(mcp, withMcp(true, ["A", "B", "C", "D"]))).detail,
    ).toBe("4 clients: A, B, C, ….");
  });

  it("Expo push: no project id, devices counted, count unknown", async () => {
    const push = kit("expo-push");
    const card = toCard(
      push,
      await checkConnection(push, makeCtx()),
      makeCtx(),
    );
    expect(card).toMatchObject({
      status: "not-connected",
      action: {
        type: "env",
        vars: ["EXPO_PUBLIC_EAS_PROJECT_ID"],
        where: "env",
      },
    });

    const set = { EXPO_PUBLIC_EAS_PROJECT_ID: "eas-project" };
    const withTokens = (pushTokens: ConnectionContext["pushTokens"]) =>
      checkConnection(push, makeCtx(set, { pushTokens }));
    expect((await withTokens(() => Promise.resolve(1))).detail).toBe(
      "EAS project set · 1 device registered.",
    );
    expect((await withTokens(() => Promise.resolve(12))).detail).toBe(
      "EAS project set · 12 devices registered.",
    );
    expect(await withTokens(() => Promise.resolve(null))).toEqual({
      status: "connected",
      detail: "EAS project set.",
    });
    // A failed count never turns a set-up connection into an error.
    expect(
      await withTokens(() => Promise.reject(new Error("no table"))),
    ).toEqual({ status: "connected", detail: "EAS project set." });
  });

  it("image generation: needs the gateway, then its model", async () => {
    const image = kit("image-generation");
    expect(await checkConnection(image, makeCtx())).toEqual({
      status: "not-connected",
      detail: "Needs the Vercel AI Gateway.",
    });

    const key = { AI_GATEWAY_API_KEY: SECRETS.AI_GATEWAY_API_KEY };
    const withModels = (
      vars: Record<string, string>,
      aiModels: ConnectionContext["aiModels"],
    ) => checkConnection(image, makeCtx(vars, { aiModels }));

    expect(
      await withModels(key, () => Promise.resolve([DEFAULT_IMAGE_MODEL])),
    ).toEqual({
      status: "connected",
      detail: `Model: ${DEFAULT_IMAGE_MODEL}.`,
    });
    // The gateway answers but doesn't list the model: not an error.
    expect(
      (await withModels(key, () => Promise.resolve([DEFAULT_AI_MODEL]))).status,
    ).toBe("unknown");
    expect(
      (await withModels(key, () => Promise.reject(new Error("401")))).status,
    ).toBe("error");

    // IMAGE_GENERATION_MODEL replaces the default; on Vercel the gateway
    // needs no key.
    expect(
      await withModels(
        {
          VERCEL_OIDC_TOKEN: "oidc",
          IMAGE_GENERATION_MODEL: "example/image-1",
        },
        () => Promise.resolve(["example/image-1"]),
      ),
    ).toEqual({ status: "connected", detail: "Model: example/image-1." });
  });
});

describe("checkConnection", () => {
  it("shows Not Checked when a check is slow", async () => {
    vi.useFakeTimers();
    const slow: ConnectionDef = {
      ...kit("smtp"),
      status: () => new Promise(() => undefined),
    };
    const pending = checkConnection(slow, makeCtx(), 3_000);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(pending).resolves.toMatchObject({ status: "unknown" });
    vi.useRealTimers();
  });

  it("shows Not Checked, not the error, when a check throws", async () => {
    const onError = vi.fn();
    const failing: ConnectionDef = {
      ...kit("smtp"),
      status: () =>
        Promise.reject(new Error(`boom ${SECRETS.PAYLOAD_DATABASE_URL}`)),
    };
    const state = await checkConnection(failing, makeCtx(), 3_000, onError);
    expect(state.status).toBe("unknown");
    expect(JSON.stringify(state)).not.toContain("db_password_value_9");
    expect(onError).toHaveBeenCalledWith("smtp", expect.any(Error));
  });

  it("runs every check in parallel", async () => {
    vi.useFakeTimers();
    const defs = Array.from({ length: 5 }, (_, i): ConnectionDef => ({
      ...kit("smtp"),
      id: `slow-${i}`,
      status: () =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ status: "connected" }), 2_000),
        ),
    }));
    const pending = buildCards(defs, makeCtx());
    await vi.advanceTimersByTimeAsync(2_000);
    const cards = await pending;
    expect(cards.map((c) => c.status)).toEqual(Array(5).fill("connected"));
    vi.useRealTimers();
  });
});

describe("what modules bring", () => {
  it("cards a module's declared connection under its slug, by env var name", async () => {
    const defs = declaredDefs(
      [
        {
          module: "example",
          id: "api",
          name: "Example API",
          category: "integrations",
          required: true,
          uses: "Example sync",
          envVars: ["MODULE_API_KEY"],
          check: false,
        },
      ],
      {},
      () => true,
      (check) => check({ req: {} as never }),
    );
    const [def] = defs;
    if (!def) throw new Error("no def");
    expect(def.id).toBe("example:api");
    expect(def.action).toEqual({
      type: "env",
      vars: ["MODULE_API_KEY"],
      where: "vercel",
    });

    const missing = await checkConnection(def, makeCtx());
    expect(missing).toEqual({
      status: "not-connected",
      detail: "MODULE_API_KEY not set.",
    });
    const set = await checkConnection(def, makeCtx(SECRETS));
    expect(set.status).toBe("connected");
    expect(JSON.stringify(set)).not.toContain(SECRETS.MODULE_API_KEY);
  });

  it("runs a module's own check, and shows a turned-off module as Disabled", async () => {
    const decl = {
      module: "example",
      id: "workspace",
      name: "Example Workspace",
      category: "integrations" as const,
      required: false,
      uses: "Example",
      envVars: [],
      check: true,
    };
    const check = vi.fn(() =>
      Promise.resolve({ status: "error" as const, detail: "Token expired." }),
    );
    const [on] = declaredDefs(
      [decl],
      { example: { workspace: check } },
      () => true,
      (c) => c({ req: {} as never }),
    );
    const [off] = declaredDefs(
      [decl],
      { example: { workspace: check } },
      () => false,
      (c) => c({ req: {} as never }),
    );
    if (!on || !off) throw new Error("no def");
    expect(await checkConnection(on, makeCtx())).toEqual({
      status: "error",
      detail: "Token expired.",
    });
    expect((await checkConnection(off, makeCtx())).status).toBe("disabled");
  });

  it("cards installed connectors, leaving out the ones kit entries cover", async () => {
    const defs = connectorDefs([
      {
        slug: "chat-adapter-slack",
        name: "Slack Connector",
        enabled: true,
        settingsPath: "/modules/chat/slack",
        parents: ["AI Chat"],
        state: () =>
          Promise.resolve({ service: "Slack", status: "not-connected" }),
      },
      {
        slug: "billing-adapter-stripe",
        name: "Stripe Connector",
        enabled: true,
        settingsPath: null,
        parents: ["Billing"],
      },
    ]);
    expect(defs.map((d) => d.id)).toEqual(["chat-adapter-slack"]);
    const [slack] = defs;
    if (!slack) throw new Error("no def");
    expect(await checkConnection(slack, makeCtx())).toEqual({
      status: "not-connected",
      detail: "Connects to Slack.",
    });
  });

  it("lists connectors that aren't installed under Available", async () => {
    const [def] = availableDefs([{ slug: "intercom", name: "Intercom" }]);
    if (!def) throw new Error("no def");
    const card = toCard(def, await checkConnection(def, makeCtx()), makeCtx());
    expect(card).toMatchObject({
      id: "available:intercom",
      category: "available",
      status: "not-installed",
      action: { type: "install", slug: "intercom" },
    });
  });
});

describe("summary and alerts", () => {
  const card = (over: Partial<ConnectionCard>): ConnectionCard => ({
    id: "x",
    name: "X",
    category: "platform",
    required: false,
    uses: "Things",
    status: "connected",
    detail: null,
    connectedBy: null,
    onBehalfOf: null,
    action: { type: "none", text: "" },
    links: [],
    docs: null,
    testEmail: null,
    source: "kit",
    ...over,
  });

  it("counts connected, required missing and errors (Available and Not Checked aside)", () => {
    const cards = [
      card({ id: "a" }),
      card({ id: "b", required: true, status: "not-connected" }),
      card({ id: "c", status: "error" }),
      card({ id: "d", required: true, status: "unknown" }),
      card({ id: "e", category: "available", status: "not-installed" }),
    ];
    const s = summarize(cards);
    expect(s).toEqual({
      total: 4,
      connected: 1,
      requiredMissing: 1,
      errors: 1,
    });
    expect(summaryLine(s)).toBe(
      "1 of 4 connected · 1 required missing · 1 error",
    );
    expect(cards.filter(needsAttention).map((c) => c.id)).toEqual(["b", "c"]);
  });

  it("raises one alert per required connection missing or broken", () => {
    const alerts = connectionAlerts(
      [
        card({
          id: "supabase",
          name: "Supabase",
          required: true,
          status: "error",
        }),
        card({
          id: "smtp",
          name: "Email",
          required: true,
          status: "not-connected",
        }),
        card({ id: "turnstile", status: "not-connected" }),
        card({ id: "jobs", required: true }),
      ],
      "production",
    );
    expect(alerts.map((a) => [a.id, a.href, a.severity])).toEqual([
      ["connection-supabase", "/connections#supabase", "critical"],
      ["connection-smtp", "/connections#smtp", "critical"],
    ]);
  });
});

describe("helpers", () => {
  it("shows a URL's host only", () => {
    expect(hostOf(SECRETS.PAYLOAD_DATABASE_URL)).toBe("db.example.test:6543");
    expect(hostOf("not a url")).toBeNull();
  });

  it("reads a hosted Supabase project ref", () => {
    expect(supabaseProjectRef("https://abcdefghijklmnopqrst.supabase.co")).toBe(
      "abcdefghijklmnopqrst",
    );
    expect(supabaseProjectRef("http://127.0.0.1:54321")).toBeNull();
  });
});

describe("sign-in emails: Supabase's Site URL", () => {
  const siteUrl = (url: string, app: string) => () =>
    Promise.resolve({ siteUrl: url, comparison: compareSiteUrl(url, app) });

  it("is an error when the Site URL is another site on the domain", async () => {
    const state = await kit("auth-emails").status(
      makeCtx(
        {},
        {
          supabase: { url: "https://ref.supabase.co", configured: true },
          supabaseSiteUrl: siteUrl(
            "https://www.example.com/",
            "https://app.example.com",
          ),
        },
      ),
    );
    expect(state.status).toBe("error");
    expect(state.detail).toContain("www.example.com");
    expect(state.detail).toContain("Set Site URL to https://app.example.com");
  });

  it("keeps the usual report when the Site URL is this app, or unknown", async () => {
    const hosted = { url: "https://ref.supabase.co", configured: true };
    expect(
      (
        await kit("auth-emails").status(
          makeCtx(
            {},
            {
              supabase: hosted,
              supabaseSiteUrl: siteUrl(
                "https://app.example.com/",
                "https://app.example.com",
              ),
            },
          ),
        )
      ).status,
    ).toBe("unknown");
    expect(
      (
        await kit("auth-emails").status(
          makeCtx(
            {},
            {
              supabase: hosted,
              supabaseSiteUrl: () => Promise.reject(new Error("down")),
            },
          ),
        )
      ).status,
    ).toBe("unknown");
    expect((await kit("auth-emails").status(makeCtx())).status).toBe(
      "connected",
    );
  });
});
