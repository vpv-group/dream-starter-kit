import "server-only";

import type { PayloadRequest } from "payload";
import { revalidateTag, unstable_cache } from "next/cache";
import { gateway } from "ai";

import type { ModuleConnectionCheck } from "@acme/mod-kit/admin";

import type {
  AvailableConnector,
  ConnectionContext,
  ConnectionDef,
  ConnectorView,
} from "./catalog";
import type { ConnectionCard } from "./types";
import { env, supabaseAnonKey } from "~/env";
import { listConnections } from "~/lib/admin/ai-agents";
import { getModulesInfo } from "~/lib/admin/modules-server";
import { getBootstrapStatus } from "~/lib/db/bootstrap-status";
import { getDreamSite } from "~/lib/dream/site";
import { publicDomain, siteEnvironment } from "~/lib/dream/site-core";
import { getMcpStoreClient, isMcpEnabled } from "~/lib/mcp/config";
import { catalogUrl } from "~/lib/mod/dream-registry";
import { disabledModuleSlugs } from "~/lib/mod/enabled";
import { getUpdates } from "~/lib/mod/updates";
import { getAuthSettings } from "~/lib/payload";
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

/**
 * Runs the /admin/connections catalog (catalog.ts) against the real site:
 * env, the Dream registry, Supabase, Payload and the installed modules.
 * Admins only (the view and routes check). Results are cached for a minute
 * per deployment in production (Next's tagged data cache, tag
 * `CONNECTIONS_TAG`); Check Again and every connect callback revalidate it.
 */
export const CONNECTIONS_TAG = "admin-connections";
const CACHE_SECONDS = 60;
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
      const s = await getAuthSettings();
      return { methods: s.methods, requireCaptcha: s.requireCaptcha };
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
      };
      return {
        external: Object.fromEntries(
          Object.entries(body.external ?? {}).map(([k, v]) => [k, v === true]),
        ),
        samlEnabled: body.saml_enabled === true,
      };
    }),
    scheduler: memo(() => getSchedulerState()),
    database: () => getBootstrapStatus(),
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

/** The last finished run in this server process (for Home's alerts). */
let lastRun: { at: number; cards: ConnectionCard[] } | null = null;
/** The run in progress, shared so concurrent callers never stack runs. */
let inflight: Promise<ConnectionCard[]> | null = null;

async function computeCards(req: PayloadRequest): Promise<ConnectionCard[]> {
  const { ctx, defs } = await buildContext(req);
  const cards = await buildCards(defs, ctx, logError(req));
  lastRun = { at: Date.now(), cards };
  return cards;
}

/**
 * For the admin alerts, which load on every /admin page: never waits on the
 * checks. Returns the last finished run (null before the first) and, when it
 * is older than a minute, starts one refresh in the background. Only one run
 * is ever in flight, so a burst of admin requests can't stack up checks and
 * exhaust the database pool.
 */
export function latestConnectionCards(
  req: PayloadRequest,
): ConnectionCard[] | null {
  const stale = !lastRun || Date.now() - lastRun.at > CACHE_SECONDS * 1000;
  if (stale && !inflight) {
    inflight = computeCards(req)
      .catch((error: unknown) => {
        logError(req)("alerts", error);
        return [] as ConnectionCard[];
      })
      .finally(() => {
        inflight = null;
      });
  }
  return lastRun?.cards ?? null;
}

/**
 * Every connection's card. Cached a minute per deployment in production
 * (dev reads fresh: `pnpm db:reset` would otherwise show the old database);
 * `fresh` skips the cache (after a connect callback).
 */
export async function getConnectionCards(
  req: PayloadRequest,
  opts: { fresh?: boolean } = {},
): Promise<ConnectionCard[]> {
  if (opts.fresh || env.NODE_ENV !== "production") return computeCards(req);
  return unstable_cache(
    () => computeCards(req),
    ["admin-connections", env.VERCEL_DEPLOYMENT_ID ?? "local"],
    { tags: [CONNECTIONS_TAG], revalidate: CACHE_SECONDS },
  )();
}

/** Re-run one card's check (Check Again) and drop the cached page. */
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

/** Drop the cached cards (Check Again, after connecting something). */
export function revalidateConnections(): void {
  try {
    lastRun = null;
    revalidateTag(CONNECTIONS_TAG, { expire: 0 });
  } catch {
    // Outside a request (tests, scripts): nothing is cached there.
  }
}
