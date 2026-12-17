import { describe, expect, it, vi } from "vitest";

import { DEFAULT_AI_MODEL } from "@acme/config";

import type { ConnectionContext, ConnectionDef } from "./catalog";
import type { ConnectionCard } from "./types";
import type { UpdatesState } from "~/lib/mod/updates-core";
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
    scheduler: () =>
      Promise.resolve({ configured: true, reachable: true, lastOkAt: null }),
    database: () => ({ status: "ok" }),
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
