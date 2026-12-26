import "server-only";

import type { PayloadRequest } from "payload";
import { after } from "next/server";
import { gateway } from "ai";

import type { ModuleConnectionCheck } from "@acme/mod-kit/admin";

import type {
  AvailableConnector,
  ConnectionContext,
  ConnectionDef,
  ConnectorView,
} from "./catalog";
import type { ConnectionCard } from "./types";
import type { SmtpEnv } from "~/lib/email/smtp";
import type { S3ConfigSource } from "~/lib/s3-config";
import { env, supabaseAnonKey } from "~/env";
import { listConnections } from "~/lib/admin/ai-agents";
import { getModulesInfo } from "~/lib/admin/modules-server";
import {
  compareSiteUrl,
  readSupabaseSiteUrl,
} from "~/lib/auth/supabase-site-url";
import { getBootstrapStatus } from "~/lib/db/bootstrap-status";
import { getDreamSite } from "~/lib/dream/site";
import { publicDomain, siteEnvironment } from "~/lib/dream/site-core";
import { resolveSmtpConfig } from "~/lib/email/smtp";
import { clearSmtpVerifyCache, verifySmtp } from "~/lib/email/smtp-verify";
import { getMcpStoreClient, isMcpEnabled } from "~/lib/mcp/config";
import { catalogUrl } from "~/lib/mod/dream-registry";
import { disabledModuleSlugs } from "~/lib/mod/enabled";
import { getUpdates } from "~/lib/mod/updates";
import { getSavedAuthSettings } from "~/lib/payload";
import { resolveS3Config } from "~/lib/s3-config";
import { getSchedulerState } from "~/lib/setup/services";
import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";
import { isSupabaseConfigured } from "~/lib/supabase/config";
import {
  modConnectionChecks,
  modConnections,
  modDeclaredConnections,
} from "~/mod/registry.admin-server.generated";
import { modInstalled } from "~/mod/registry.data.generated";
import { headBucket } from "./bucket";
import {
  availableDefs,
  buildCards,
  CHECK_TIMEOUT_MS,
  checkConnection,
  connectorDefs,
  declaredDefs,
  KIT_CONNECTIONS,
  toCard,
} from "./catalog";
import { createRunCache } from "./run-cache";

/**
 * Runs the /admin/connections catalog (catalog.ts) against the real site:
 * env, the Dream registry, Supabase, Payload and the installed modules.
 * Admins only (the view and routes check). The page always works on a new
 * run; Home's alerts and the Site License panel reuse the last finished one
 * (`latestConnectionCards`, run-cache.ts).
 */
/** The alerts show a finished run as it is for a minute. */
const FRESH_MS = 60_000;
/** Older than that it is refreshed; older than this it is never shown. */
const MAX_AGE_MS = 5 * 60_000;
/**
 * The page joins a run that began this recently (the alerts on the same
 * page), never an older one, which may predate what was just connected.
 */
const JOIN_MS = 1_000;
/** A run that took this long was paused part-way: its result isn't kept. */
const MAX_RUN_MS = 30_000;
/**
 * How long the alerts wait for a run when none is recent enough to show.
 * Under the 4 seconds the alerts give each provider (attention-server.ts).
 */
const ALERTS_WAIT_MS = 2_500;
/** The AI Gateway's model list changes rarely: keep it for an hour. */
const MODELS_CACHE_MS = 60 * 60_000;

let modelsCache: { at: number; ids: string[] } | null = null;

function memo<T>(fn: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => (p ??= fn());
}

async function loadAvailable(): Promise<AvailableConnector[]> {
  // The public catalog the Modules page reads. Entries say `kind:
  // "connector"` once the registry sends it; until then the tab is empty.
  const res = await fetch(catalogUrl(), {
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) return [];
  const body = (await res.json().catch(() => ({}))) as {
    modules?: {
      slug?: unknown;
      name?: unknown;
      description?: unknown;
      kind?: unknown;
    }[];
  };
  const installed = new Set(modInstalled.map((m) => m.slug));
  return (body.modules ?? []).flatMap((m) =>
    m.kind === "connector" &&
    typeof m.slug === "string" &&
    typeof m.name === "string" &&
    !installed.has(m.slug)
      ? [
          {
            slug: m.slug,
            name: m.name,
            ...(typeof m.description === "string"
              ? { description: m.description }
              : {}),
          },
        ]
      : [],
  );
}

/** The live context for one run (each getter runs at most once). */
async function buildContext(
  req: PayloadRequest,
): Promise<{ ctx: ConnectionContext; defs: ConnectionDef[] }> {
  const [modules, disabled, available] = await Promise.all([
    getModulesInfo(req),
    disabledModuleSlugs().then((s) => new Set(s)),
    loadAvailable().catch(() => [] as AvailableConnector[]),
  ]);
  const connectors: ConnectorView[] = modules
    .filter((m) => m.kind === "connector")
    .map((m) => {
      const provider = modConnections[m.slug];
      return {
        slug: m.slug,
        name: m.name,
        enabled: m.enabled,
        settingsPath: m.settingsPath,
        parents: m.parents.map((p) => p.name),
        ...(provider ? { state: () => provider({ req }) } : {}),
      };
    });

  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const ctx: ConnectionContext = {
    env(name) {
      // By name: module-declared variables aren't in the env schema. Only
      // ever tested for being set, or read for a non-secret detail.
      // eslint-disable-next-line no-restricted-properties
      const value = process.env[name]?.trim();
      if (!value) return undefined;
      return value;
    },
    fetch: (input, init) =>
      fetch(input, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS), ...init }),
    environment: siteEnvironment({
      siteKind: env.DREAM_SITE_KIND ?? null,
      vercelEnv: env.VERCEL_ENV ?? null,
      domain: publicDomain(getSiteUrl()),
    }),
    supabase: { url: supabaseUrl, configured: isSupabaseConfigured() },
    registry: memo(() => getUpdates()),
    dreamSite: memo(async () => {
      const site = await getDreamSite(req.payload);
      return {
        licenseKeyPrefix: site.licenseKeyPrefix ?? null,
        registeredAt: site.registeredAt ?? null,
        lastReportedAt: site.lastReportedAt ?? null,
        lastError: site.lastError ?? null,
      };
    }),
    authSettings: memo(async () => {
      const s = await getSavedAuthSettings();
      return {
        methods: s.methods,
        requireCaptcha: s.requireCaptcha,
        phoneSignup: s.phoneSignup,
      };
    }),
    supabaseAuth: memo(async () => {
      const res = await fetch(
        `${supabaseUrl.replace(/\/$/, "")}/auth/v1/settings`,
        {
          headers: { apikey: supabaseAnonKey() },
          cache: "no-store",
          signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
        },
      );
      if (!res.ok) throw new Error(`auth settings: HTTP ${res.status}`);
      const body = (await res.json()) as {
        external?: Record<string, unknown>;
        saml_enabled?: unknown;
        phone_autoconfirm?: unknown;
        sms_provider?: unknown;
      };
      return {
        external: Object.fromEntries(
          Object.entries(body.external ?? {}).map(([k, v]) => [k, v === true]),
        ),
        samlEnabled: body.saml_enabled === true,
        phoneAutoconfirm: body.phone_autoconfirm === true,
        smsProvider:
          typeof body.sms_provider === "string" ? body.sms_provider : null,
      };
    }),
    supabaseSiteUrl: memo(async () => {
      const siteUrl = await readSupabaseSiteUrl(
        supabaseUrl,
        supabaseAnonKey(),
        (input, init) =>
          fetch(input, {
            ...init,
            signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
          }),
      );
      if (!siteUrl) return null;
      return { siteUrl, comparison: compareSiteUrl(siteUrl, getSiteUrl()) };
    }),
    scheduler: memo(() => getSchedulerState()),
    database: () => getBootstrapStatus(),
    smtpVerify: memo(async () => {
      // Raw env, like payload.config.ts's email adapter: the same server.
      // eslint-disable-next-line no-restricted-properties
      const config = resolveSmtpConfig(process.env as SmtpEnv);
      return config ? verifySmtp(config) : { ok: false, reason: "refused" };
    }),
    storageBucket: memo(async () => {
      // Raw env, like payload.config.ts's storage adapter: the same bucket.
      // eslint-disable-next-line no-restricted-properties
      const config = resolveS3Config(process.env as S3ConfigSource);
      if (!config) return null;
      const state = await headBucket(config, CHECK_TIMEOUT_MS - 500);
      return { bucket: config.bucket, state };
    }),
    aiModels: memo(async () => {
      if (modelsCache && Date.now() - modelsCache.at < MODELS_CACHE_MS) {
        return modelsCache.ids;
      }
      const { models } = await gateway.getAvailableModels();
      const ids = models.map((m) => m.id);
      modelsCache = { at: Date.now(), ids };
      return ids;
    }),
    mcp: memo(async () => {
      if (!(await isMcpEnabled())) return { enabled: false, clients: [] };
      const live = await listConnections(getMcpStoreClient()).catch(() => []);
      return {
        enabled: true,
        clients: [...new Set(live.map((c) => c.clientName))],
      };
    }),
    pushTokens: memo(async () => {
      if (!modInstalled.some((m) => m.slug === "notifications")) return null;
      const { count, error } = await createAdminClient()
        .from("mod_notifications_push_tokens")
        .select("*", { count: "exact", head: true });
      return error ? null : (count ?? null);
    }),
    connector: (slug) => connectors.find((c) => c.slug === slug) ?? null,
  };

  const runModuleCheck = (check: ModuleConnectionCheck) => check({ req });
  const defs = [
    ...KIT_CONNECTIONS,
    ...connectorDefs(connectors),
    ...declaredDefs(
      modDeclaredConnections.filter((d) =>
        modInstalled.some((m) => m.slug === d.module),
      ),
      modConnectionChecks,
      (module) => !disabled.has(module),
      runModuleCheck,
    ),
    ...availableDefs(available),
  ];
  return { ctx, defs };
}

function logError(req: PayloadRequest) {
  return (id: string, error: unknown) =>
    req.payload.logger.warn(
      `[admin-connections] ${id}: ${error instanceof Error ? error.message : String(error)}`,
    );
}

/**
 * The last finished run in this server process, and the one in progress:
 * shared, so the page and the alerts on it don't run the catalog twice and
 * a burst of admin requests can't stack up checks on the database pool.
 */
const runs = createRunCache<ConnectionCard[]>({
  freshMs: FRESH_MS,
  maxAgeMs: MAX_AGE_MS,
  joinMs: JOIN_MS,
  maxRunMs: MAX_RUN_MS,
});

async function computeCards(req: PayloadRequest): Promise<ConnectionCard[]> {
  const { ctx, defs } = await buildContext(req);
  return buildCards(defs, ctx, logError(req));
}

/**
 * Lets a run finish after the response is sent. Without it a serverless
 * host may stop the run half-way, and every check would time out the moment
 * the instance wakes. Outside a request there is nothing to hold open.
 */
function keepAlive(run: Promise<unknown>): void {
  try {
    after(run);
  } catch {
    // Not in a request (a script, a job): the process keeps running anyway.
  }
}

/**
 * For the admin alerts, which load on every /admin page, and the Site
 * License panel. A run from the last minute is returned as it is; one up
 * to five minutes old is returned while a refresh runs behind it; with
 * nothing that recent (a new server instance) it waits for the run, but
 * only `waitMs`, and returns null if that isn't enough. The run then
 * finishes after the response and is there for the next page.
 */
export function latestConnectionCards(
  req: PayloadRequest,
  waitMs: number = ALERTS_WAIT_MS,
): Promise<ConnectionCard[] | null> {
  return runs.latest(() => computeCards(req), {
    waitMs,
    keepAlive,
    onError: (error) => logError(req)("alerts", error),
  });
}

/**
 * Every connection's card, from a new run (or one that began within the
 * last second, so the alerts on the same page don't start another). The
 * page is admin-only and visited rarely, and every check has its own time
 * limit, so it never shows a state from before something was connected or
 * disconnected. The run is kept for the alerts.
 */
export function getConnectionCards(
  req: PayloadRequest,
): Promise<ConnectionCard[]> {
  return runs.run(() => computeCards(req));
}

/** Re-run one card's check (Check Again) and drop the alerts' last run. */
export async function recheckConnection(
  req: PayloadRequest,
  id: string,
): Promise<ConnectionCard | null> {
  revalidateConnections();
  const { ctx, defs } = await buildContext(req);
  const def = defs.find((d) => d.id === id);
  if (!def) return null;
  const state = await checkConnection(
    def,
    ctx,
    CHECK_TIMEOUT_MS,
    logError(req),
  );
  return toCard(def, state, ctx);
}

/** Drop the alerts' last run (Check Again, after connecting something). */
export function revalidateConnections(): void {
  runs.invalidate();
  clearSmtpVerifyCache();
}
