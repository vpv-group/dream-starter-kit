import type { PhoneSignup } from "@acme/app";
import type {
  ModuleConnectionCheck,
  ModuleConnectionDecl,
} from "@acme/mod-kit/admin";
import { DEFAULT_AI_MODEL, DEFAULT_IMAGE_MODEL } from "@acme/config";

import type {
  ConnectionAction,
  ConnectionCard,
  ConnectionCategory,
  ConnectionLink,
  ConnectionState,
} from "./types";
import type { SiteUrlComparison } from "~/lib/auth/supabase-site-url";
import type { SiteEnvironment } from "~/lib/dream/site-kind";
import type { UpdatesProblem, UpdatesState } from "~/lib/mod/updates-core";

/**
 * The catalog behind /admin/connections (docs/CONNECTIONS.md): every
 * connection the kit knows, plus builders for what modules bring (installed
 * connectors, connections modules declare, connectors not installed yet).
 *
 * Each entry's `status` gets a `ConnectionContext`: everything it reads is
 * injected (env, registry, Supabase, Payload), so this file stays pure and
 * unit-tested with fakes (catalog.test.ts); `run.ts` wires the real one,
 * server-side. A status never returns a secret: only whether a variable is
 * set, whether a service answers, and non-secret details (host, project,
 * repository, model).
 *
 * Adding a connection is one entry here plus a test. A kit feature that
 * needs an outside service adds its entry in the same change.
 */

/** The kit's docs on GitHub; an entry's `docs` is relative to it. */
export const KIT_DOCS_URL =
  "https://github.com/vpv-group/dream-starter-kit/blob/main/docs/";

/** How long one status check may take before it shows "Not Checked". */
export const CHECK_TIMEOUT_MS = 3_000;

/** Supabase Auth's public settings (GET /auth/v1/settings). */
export interface SupabaseAuthSettings {
  /** Providers on in Supabase: `google`, `apple`, `anonymous_users`, … */
  external: Record<string, boolean>;
  samlEnabled: boolean;
  /** Numbers are accepted without a texted code. */
  phoneAutoconfirm?: boolean;
  /** `twilio`, `messagebird`, …; set even while phones are off. */
  smsProvider?: string | null;
}

/** Supabase Cron calling the app (public.kit_scheduler_status). */
export interface SchedulerView {
  configured: boolean;
  reachable: boolean | null;
  lastFailure?: string | null;
  lastOkAt?: string | null;
}

/** The runtime database bootstrap's last result (lib/db/bootstrap-status). */
export interface DatabaseView {
  status: string;
  error?: { message: string };
}

/** The `dream-site` global, without its key. */
export interface DreamSiteView {
  licenseKeyPrefix?: string | null;
  registeredAt?: string | null;
  lastReportedAt?: string | null;
  lastError?: string | null;
}

/** The SMTP server's answer to a sign-in without a message. */
export type SmtpVerifyView =
  | { ok: true }
  | { ok: false; reason: "auth" | "unreachable" | "tls" | "refused" };

/** Whether the uploads bucket exists and the keys may open it. */
export interface StorageBucketView {
  bucket: string;
  state: "ok" | "missing" | "denied";
}

/** An installed connector module and what it reports. */
export interface ConnectorView {
  slug: string;
  name: string;
  enabled: boolean;
  /** Admin-relative path of its settings. */
  settingsPath: string | null;
  /** The modules it plugs into, by name. */
  parents: string[];
  /** Its `admin.connection` report, if it has one (throws on failure). */
  state?: () => Promise<{
    service: string;
    status: "connected" | "not-connected" | "error";
    detail?: string;
  }>;
}

/** A connector in the Dream catalog that isn't installed. */
export interface AvailableConnector {
  slug: string;
  name: string;
  description?: string;
}

/** Everything a status check may read. Each getter is memoized per run. */
export interface ConnectionContext {
  /** An env var, trimmed; unset or blank is `undefined`. Never shown. */
  env(name: string): string | undefined;
  fetch: typeof fetch;
  /** Production / staging / development (lib/dream/site-core.ts). */
  environment: SiteEnvironment;
  /** The public Supabase URL, and whether real keys are set (not placeholders). */
  supabase: { url: string | null; configured: boolean };
  /** The Dream registry's view of this site (connections, who made them). */
  registry(): Promise<UpdatesState | UpdatesProblem>;
  dreamSite(): Promise<DreamSiteView>;
  /** System → Authentication: methods on, captcha on. */
  authSettings(): Promise<{
    methods: Record<string, boolean>;
    requireCaptcha: boolean;
    /** What staff saved, whether or not Supabase can text. */
    phoneSignup?: PhoneSignup;
  }>;
  /** Throws when Supabase Auth doesn't answer. */
  supabaseAuth(): Promise<SupabaseAuthSettings>;
  /**
   * Supabase's Site URL compared with this app's URL (null when Supabase
   * didn't say). Emailed links use the Site URL. Throws when Auth doesn't
   * answer.
   */
  supabaseSiteUrl(): Promise<{
    siteUrl: string;
    comparison: SiteUrlComparison;
  } | null>;
  scheduler(): Promise<SchedulerView>;
  database(): DatabaseView;
  /**
   * Connects to SMTP_HOST, upgrades to TLS when offered and signs in with
   * SMTP_USER/SMTP_PASS, sending nothing (kept 10 minutes). A refusal is a
   * result; throws only when the check couldn't run.
   */
  smtpVerify(): Promise<SmtpVerifyView>;
  /**
   * The upload store's answer for the uploads bucket (a HEAD with the
   * uploads' own settings), or null when those settings don't resolve.
   * Throws when the store doesn't answer.
   */
  storageBucket(): Promise<StorageBucketView | null>;
  /** The AI Gateway's model ids (cached an hour). Throws when refused. */
  aiModels(): Promise<string[]>;
  mcp(): Promise<{ enabled: boolean; clients: string[] }>;
  /** Devices registered for push (null when unknown). */
  pushTokens(): Promise<number | null>;
  /** An installed connector module, or null. */
  connector(slug: string): ConnectorView | null;
}

/** One connection the catalog knows. */
export interface ConnectionDef {
  /** Stable: anchors (`#github`) and alerts use it. */
  id: string;
  name: string;
  category: ConnectionCategory;
  /** Missing = a warning on the page and an alert; `production` only there. */
  required: boolean | "production";
  /** What depends on it. */
  uses: string;
  /** Server-only; runs with a 3 s limit (`checkConnection`). */
  status: (ctx: ConnectionContext) => Promise<ConnectionState>;
  action: ConnectionAction;
  /** The docs section: relative to `KIT_DOCS_URL`, or a full URL. */
  docs: string;
  links?: (ctx: ConnectionContext) => ConnectionLink[];
  /** A Send Test Email button posting to this admin-only route. */
  testEmail?: string;
  /** `kit` or the module that brings it. */
  source?: string;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const isSet = (ctx: ConnectionContext, name: string) => Boolean(ctx.env(name));

/** A URL's host, never its credentials or path. */
export function hostOf(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  } catch {
    return null;
  }
}

function isLocalHost(url: string | null): boolean {
  const host = hostOf(url)?.split(":")[0];
  return host === "127.0.0.1" || host === "localhost";
}

/** A hosted Supabase project's ref (its subdomain), or null. */
export function supabaseProjectRef(url: string | null): string | null {
  const host = hostOf(url);
  const match = host
    ? /^([a-z0-9]{16,})\.supabase\.(co|in|net)$/.exec(host)
    : null;
  return match?.[1] ?? null;
}

function supabaseDashboard(
  ctx: ConnectionContext,
  path: string,
): ConnectionLink[] {
  const ref = supabaseProjectRef(ctx.supabase.url);
  return ref
    ? [
        {
          label: "Open in Supabase",
          href: `https://supabase.com/dashboard/project/${ref}/${path}`,
        },
      ]
    : [];
}

/** The registry's answer when it gave one, else null (never throws). */
async function registryOk(
  ctx: ConnectionContext,
): Promise<UpdatesState | null> {
  try {
    const r = await ctx.registry();
    return r.status === "ok" ? r : null;
  } catch {
    return null;
  }
}

function relativeDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  return new Date(at).toISOString().slice(0, 10);
}

const AUTH_SETTINGS_PATH = "/globals/authentication-settings";

/** Cloudflare's server-side token check (Turnstile's siteverify). */
export const TURNSTILE_SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Asks Cloudflare whether a Turnstile secret is valid, with a token no
 * widget issued. A valid secret gets the token refused
 * (`invalid-input-response`); a wrong one gets `invalid-input-secret`.
 * Cloudflare's test secrets pass or fail any token, and are valid too.
 * `unknown` when Cloudflare gave no usable answer.
 */
async function turnstileSecretValid(
  ctx: ConnectionContext,
  secret: string,
): Promise<"valid" | "invalid" | "unknown"> {
  let body: { success?: unknown; "error-codes"?: unknown };
  try {
    const res = await ctx.fetch(TURNSTILE_SITEVERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        secret,
        response: "connections-check",
      }).toString(),
      cache: "no-store",
    });
    body = (await res.json()) as typeof body;
  } catch {
    return "unknown";
  }
  const codes = Array.isArray(body["error-codes"])
    ? body["error-codes"].map(String)
    : [];
  if (
    codes.includes("invalid-input-secret") ||
    codes.includes("missing-input-secret")
  ) {
    return "invalid";
  }
  if (
    body.success === true ||
    codes.includes("invalid-input-response") ||
    codes.includes("timeout-or-duplicate")
  ) {
    return "valid";
  }
  return "unknown";
}

/* -------------------------------------------------------------------------- */
/* The kit's entries                                                           */
/* -------------------------------------------------------------------------- */

const PHONE_OFF = "Off in System → Authentication → Sign-Up.";

/** Supabase's SMS providers, by the name it reports. */
const SMS_PROVIDERS: Record<string, string> = {
  twilio: "Twilio",
  twilio_verify: "Twilio Verify",
  messagebird: "MessageBird",
  vonage: "Vonage",
  textlocal: "TextLocal",
};

const signIn = (
  id: "google" | "apple" | "facebook" | "sso",
  name: string,
  inSupabase: (s: SupabaseAuthSettings) => boolean,
): ConnectionDef => ({
  id,
  name,
  category: "sign-in",
  required: false,
  uses: `The ${name} button on sign-in and sign-up`,
  docs: `CONNECTIONS.md#${id}`,
  action: { type: "settings", path: AUTH_SETTINGS_PATH },
  links: (ctx) => supabaseDashboard(ctx, "auth/providers"),
  async status(ctx) {
    const kitOn = Boolean((await ctx.authSettings()).methods[id]);
    let supabaseOn: boolean;
    try {
      supabaseOn = inSupabase(await ctx.supabaseAuth());
    } catch {
      return kitOn
        ? { status: "unknown", detail: "Supabase Auth didn't answer." }
        : {
            status: "not-connected",
            detail: "Off in System → Authentication.",
          };
    }
    if (kitOn && supabaseOn) {
      return { status: "connected", detail: "On here and in Supabase." };
    }
    if (kitOn) {
      return {
        status: "error",
        detail: `On in System → Authentication but off in Supabase: the button fails.`,
      };
    }
    return {
      status: "not-connected",
      detail: supabaseOn
        ? "On in Supabase; turn it on in System → Authentication."
        : "Off in System → Authentication and in Supabase.",
    };
  },
});

export const KIT_CONNECTIONS: ConnectionDef[] = [
  {
    id: "dream-license",
    name: "Dream License",
    category: "platform",
    required: false,
    uses: "Kit updates, free modules and the module registry",
    docs: "MODULES.md#site-license",
    action: { type: "settings", path: "/globals/dream-site" },
    async status(ctx) {
      if (ctx.env("DREAM_TELEMETRY") === "off") {
        return {
          status: "disabled",
          detail: "DREAM_TELEMETRY=off: this site doesn't register.",
        };
      }
      const site = await ctx.dreamSite();
      const kind =
        ctx.environment === "production"
          ? "Production"
          : ctx.environment === "staging"
            ? "Staging"
            : "Development";
      if (site.licenseKeyPrefix) {
        const last = relativeDate(site.lastReportedAt ?? site.registeredAt);
        return {
          status: "connected",
          detail: `${kind} · registered${last ? ` · last check-in ${last}` : ""}.`,
        };
      }
      if (site.lastError) {
        return { status: "error", detail: site.lastError.slice(0, 160) };
      }
      return {
        status: "not-connected",
        detail: "Registers after the first setup on a public domain.",
      };
    },
  },
  {
    id: "supabase",
    name: "Supabase",
    category: "platform",
    required: true,
    uses: "The database, sign-in, file storage and background jobs",
    docs: "CONNECTIONS.md#supabase",
    action: {
      type: "env",
      vars: [
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "SUPABASE_SERVICE_ROLE_KEY",
      ],
      where: "vercel",
    },
    links: (ctx) => supabaseDashboard(ctx, ""),
    async status(ctx) {
      const registry = await registryOk(ctx);
      const by = registry?.backendBy;
      // "Connect" sets up sign-in links and emails through the registry.
      const connect: ConnectionAction | undefined =
        registry?.canConfigureBackend && !registry.backendConfigured
          ? { type: "connect", target: "supabase" }
          : undefined;
      if (!ctx.supabase.configured) {
        return {
          status: "not-connected",
          detail: "This deploy still has placeholder Supabase settings.",
          ...(connect ? { action: connect } : {}),
        };
      }
      try {
        await ctx.supabaseAuth();
      } catch {
        return { status: "error", detail: "Supabase Auth didn't answer." };
      }
      if (!isSet(ctx, "SUPABASE_SERVICE_ROLE_KEY")) {
        return {
          status: "error",
          detail:
            "SUPABASE_SERVICE_ROLE_KEY isn't set: invites, uploads and jobs fail.",
        };
      }
      const ref = supabaseProjectRef(ctx.supabase.url);
      return {
        status: "connected",
        detail: ref
          ? `Project ${ref}.`
          : isLocalHost(ctx.supabase.url)
            ? "Local Supabase."
            : `${hostOf(ctx.supabase.url) ?? "Supabase"}.`,
        connectedBy: by?.connectedBy ?? null,
        onBehalfOf: by?.onBehalfOf ?? null,
        ...(connect ? { action: connect } : {}),
      };
    },
  },
  {
    id: "database",
    name: "Database (Payload)",
    category: "platform",
    required: true,
    uses: "The admin, content and every page that reads it",
    docs: "CONNECTIONS.md#database",
    action: {
      type: "env",
      vars: ["PAYLOAD_DATABASE_URL", "POSTGRES_URL", "SUPABASE_DB_URL"],
      where: "vercel",
    },
    // eslint-disable-next-line @typescript-eslint/require-await
    async status(ctx) {
      const via = ctx.env("PAYLOAD_DATABASE_URL")
        ? "PAYLOAD_DATABASE_URL"
        : ctx.env("POSTGRES_URL")
          ? "POSTGRES_URL"
          : ctx.env("SUPABASE_DB_URL")
            ? "SUPABASE_DB_URL"
            : ctx.env("POSTGRES_URL_NON_POOLING")
              ? "POSTGRES_URL_NON_POOLING"
              : null;
      if (!via) {
        return {
          status: "not-connected",
          detail: "No database URL is set.",
        };
      }
      const boot = ctx.database();
      if (boot.status === "error") {
        return {
          status: "error",
          detail:
            `Setting up the database failed: ${boot.error?.message ?? "see the server log"}`.slice(
              0,
              160,
            ),
        };
      }
      const host = hostOf(ctx.env(via));
      return {
        status: "connected",
        detail: `${via === "PAYLOAD_DATABASE_URL" ? "Through" : "Derived from"} ${via}${host ? ` (${host})` : ""}.`,
      };
    },
  },
  {
    id: "vercel",
    name: "Hosting: Vercel",
    category: "platform",
    required: "production",
    uses: "Deploys, previews and the production address",
    docs: "CONNECTIONS.md#vercel",
    action: { type: "none", text: "Connected when you deploy through Dream." },
    async status(ctx) {
      const registry = await registryOk(ctx);
      const hosting = registry?.hosting;
      const vercelEnv = ctx.env("VERCEL_ENV");
      const who = {
        connectedBy: hosting?.connectedBy ?? null,
        onBehalfOf: hosting?.onBehalfOf ?? null,
      };
      if (vercelEnv || hosting) {
        const url = ctx.env("NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL");
        const project =
          hosting?.project && hosting.team
            ? `${hosting.team}/${hosting.project}`
            : (hosting?.project ?? null);
        const parts = [
          vercelEnv
            ? `${vercelEnv[0]?.toUpperCase()}${vercelEnv.slice(1)}`
            : null,
          project,
          url,
        ].filter(Boolean);
        return {
          status: "connected",
          detail: `${parts.join(" · ")}.`,
          ...who,
        };
      }
      // Hosted somewhere else: there is nothing to connect here, so it is
      // never required (a required card the admin can't clear would raise
      // a permanent alert on a self-hosted production site).
      return {
        status: "not-connected",
        required: false,
        detail: "This site isn't running on Vercel.",
        ...(registry?.canConnectHosting
          ? { action: { type: "connect", target: "vercel" } as const }
          : {}),
      };
    },
  },
  {
    id: "github",
    name: "Source: GitHub",
    category: "platform",
    required: false,
    uses: "Kit and module updates, and installing modules from the admin",
    docs: "MODULES.md#admin-panel--automatic-updates",
    action: { type: "connect", target: "github" },
    async status(ctx) {
      const registry = await ctx.registry();
      if (registry.status === "no-site-key") {
        return {
          status: "not-connected",
          detail: "Connects once this site has its Dream license.",
          action: { type: "settings", path: "/globals/dream-site" },
        };
      }
      if (registry.status !== "ok") {
        return { status: "unknown", detail: "Dream didn't answer." };
      }
      if (registry.connected) {
        return {
          status: "connected",
          detail: `${registry.repo ?? "Connected"}.`,
          connectedBy: registry.sourceBy?.connectedBy ?? null,
          onBehalfOf: registry.sourceBy?.onBehalfOf ?? null,
        };
      }
      return {
        status: "not-connected",
        detail: "Updates arrive as pull requests once it's connected.",
        ...(registry.brokerConfigured
          ? {}
          : {
              action: {
                type: "none",
                text: "Dream hasn't switched on GitHub connections yet.",
              } as const,
            }),
      };
    },
  },
  {
    id: "jobs",
    name: "Background Jobs and Cron",
    category: "platform",
    required: true,
    uses: "Scheduled push notifications, user sync, site check-ins",
    docs: "CONNECTIONS.md#jobs",
    action: { type: "settings", path: "/collections/payload-jobs" },
    async status(ctx) {
      const s = await ctx.scheduler();
      const secret = isSet(ctx, "CRON_SECRET")
        ? "CRON_SECRET set"
        : "cron secret derived from the service key";
      if (!s.configured) {
        return {
          status: "not-connected",
          detail:
            "Supabase Cron isn't set up yet; it is after the app boots against this database.",
        };
      }
      if (s.reachable === false) {
        return {
          status: "error",
          detail:
            `Supabase Cron couldn't reach the app${s.lastFailure ? ` (${s.lastFailure})` : ""}.`.slice(
              0,
              160,
            ),
        };
      }
      const last = s.lastOkAt ? relativeDate(s.lastOkAt) : null;
      return {
        status: "connected",
        detail: `${last ? `Last ran ${last}` : "Scheduled"} · ${secret}.`,
      };
    },
  },
  {
    id: "ai-gateway",
    name: "Vercel AI Gateway",
    category: "ai",
    required: false,
    uses: "AI chat, the admin assistant and image generation",
    docs: "CONNECTIONS.md#ai-gateway",
    action: { type: "env", vars: ["AI_GATEWAY_API_KEY"], where: "vercel" },
    links: () => [
      { label: "AI Gateway docs", href: "https://vercel.com/docs/ai-gateway" },
    ],
    async status(ctx) {
      if (
        !isSet(ctx, "AI_GATEWAY_API_KEY") &&
        !isSet(ctx, "VERCEL_OIDC_TOKEN")
      ) {
        return {
          status: "not-connected",
          detail: "Set AI_GATEWAY_API_KEY, or deploy on Vercel.",
        };
      }
      let models: string[];
      try {
        models = await ctx.aiModels();
      } catch {
        return {
          status: "error",
          detail: "The gateway refused the key or didn't answer.",
        };
      }
      return {
        status: "connected",
        detail: models.includes(DEFAULT_AI_MODEL)
          ? `Default model: ${DEFAULT_AI_MODEL}.`
          : `Default model ${DEFAULT_AI_MODEL} isn't offered; chat falls back.`,
      };
    },
  },
  {
    id: "image-generation",
    name: "Image Generation",
    category: "ai",
    required: false,
    uses: "Generated cover images in the admin",
    docs: "CONNECTIONS.md#image-generation",
    action: {
      type: "settings",
      path: "/globals/image-generation-settings",
    },
    async status(ctx) {
      const model = ctx.env("IMAGE_GENERATION_MODEL") ?? DEFAULT_IMAGE_MODEL;
      if (
        !isSet(ctx, "AI_GATEWAY_API_KEY") &&
        !isSet(ctx, "VERCEL_OIDC_TOKEN")
      ) {
        return {
          status: "not-connected",
          detail: "Needs the Vercel AI Gateway.",
        };
      }
      let models: string[];
      try {
        models = await ctx.aiModels();
      } catch {
        return { status: "error", detail: "The AI Gateway didn't answer." };
      }
      return models.includes(model)
        ? { status: "connected", detail: `Model: ${model}.` }
        : {
            status: "unknown",
            detail: `Couldn't confirm ${model} through the gateway.`,
          };
    },
  },
  {
    id: "smtp",
    name: "Email Delivery (SMTP)",
    category: "email",
    required: "production",
    uses: "The app's own emails (security notices, form replies)",
    docs: "CONNECTIONS.md#smtp",
    testEmail: "/api/cms/connections/test-email",
    action: {
      type: "env",
      vars: [
        "SMTP_HOST",
        "SMTP_PORT",
        "SMTP_USER",
        "SMTP_PASS",
        "SMTP_FROM_ADDRESS",
      ],
      where: "vercel",
    },
    async status(ctx) {
      const host = ctx.env("SMTP_HOST");
      if (!host) {
        return {
          status: "not-connected",
          detail: "Emails are written to the server log instead of sent.",
        };
      }
      const port = ctx.env("SMTP_PORT") ?? "587";
      const from = ctx.env("SMTP_FROM_ADDRESS");
      const local = host === "127.0.0.1" || host === "localhost";
      const server = `${host}:${port}`;
      // Connects and signs in without sending anything.
      const verify = await ctx.smtpVerify();
      if (!verify.ok) {
        return {
          status: "error",
          detail: {
            auth: `${server} refused the sign-in: check SMTP_USER and SMTP_PASS.`,
            unreachable: `${server} didn't answer: check SMTP_HOST and SMTP_PORT.`,
            tls: `${server} failed the secure connection: check SMTP_PORT (465 or 587).`,
            refused: `${server} refused the connection.`,
          }[verify.reason],
        };
      }
      const signedIn = isSet(ctx, "SMTP_USER") && isSet(ctx, "SMTP_PASS");
      return {
        status: "connected",
        detail: `${server}${local ? " (local mail catcher)" : ""} ${signedIn ? "accepted the sign-in" : "answered"}${from ? ` · from ${from}` : ""}.`,
      };
    },
  },
  {
    id: "auth-emails",
    name: "Sign-In Emails (Supabase)",
    category: "email",
    required: "production",
    uses: "Confirmation codes, magic links, invites and password resets",
    docs: "CONNECTIONS.md#auth-emails",
    testEmail: "/api/cms/auth/test-email",
    action: {
      type: "none",
      text: "Set in Supabase → Authentication → Emails → SMTP Settings.",
    },
    links: (ctx) => [
      ...supabaseDashboard(ctx, "auth/smtp"),
      ...supabaseDashboard(ctx, "auth/url-configuration").map((l) => ({
        ...l,
        label: "URL Configuration",
      })),
    ],
    async status(ctx) {
      // The links in these emails start with Supabase's Site URL: wrong, and
      // every one opens a page that doesn't exist (an app on a subdomain with
      // the Site URL on the root domain's marketing site, for instance).
      if (ctx.supabase.configured) {
        const site = await ctx.supabaseSiteUrl().catch(() => null);
        if (site && !site.comparison.ok) {
          return {
            status: "error",
            detail: site.comparison.message,
            action: {
              type: "none",
              text: "Set in Supabase → Authentication → URL Configuration → Site URL.",
            },
          };
        }
      }
      if (isLocalHost(ctx.supabase.url)) {
        return {
          status: "connected",
          detail: "Local Supabase: the mail catcher (Mailpit) receives them.",
        };
      }
      return {
        status: "unknown",
        detail:
          "Supabase doesn't tell the app its sender. Its built-in one sends only a few an hour.",
      };
    },
  },
  {
    id: "storage",
    name: "File Storage",
    category: "storage",
    required: false,
    uses: "Uploads in the admin (images, audio, files)",
    docs: "CONNECTIONS.md#storage",
    action: {
      type: "env",
      vars: [
        "S3_ENDPOINT",
        "S3_REGION",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
        "S3_BUCKET",
      ],
      where: "vercel",
    },
    async status(ctx) {
      const ownKeys =
        isSet(ctx, "S3_ACCESS_KEY_ID") && isSet(ctx, "S3_SECRET_ACCESS_KEY");
      if (
        !ownKeys &&
        !(ctx.supabase.configured && isSet(ctx, "SUPABASE_SERVICE_ROLE_KEY"))
      ) {
        return {
          status: "not-connected",
          detail: "Needs SUPABASE_SERVICE_ROLE_KEY, or the S3_* keys.",
        };
      }
      const host = ownKeys ? hostOf(ctx.env("S3_ENDPOINT")) : null;
      const where = ownKeys
        ? host
          ? ` at ${host}`
          : " (AWS S3)"
        : " in Supabase Storage";
      // A HEAD on the bucket, with the uploads' own keys: reads nothing.
      let answer: StorageBucketView | null;
      try {
        answer = await ctx.storageBucket();
      } catch {
        return {
          status: "error",
          detail: ownKeys
            ? `The S3 endpoint${host ? ` ${host}` : ""} didn't answer.`
            : "Supabase Storage didn't answer.",
        };
      }
      if (!answer) {
        return {
          status: "not-connected",
          detail:
            "Uploads can't reach Supabase Storage from these settings: set the S3_* keys.",
        };
      }
      const { bucket } = answer;
      if (answer.state === "missing") {
        return {
          status: "error",
          detail: `Bucket ${bucket} doesn't exist${where}.`,
        };
      }
      if (answer.state === "denied") {
        return {
          status: "error",
          detail: `The storage keys can't open bucket ${bucket}${where}.`,
        };
      }
      return {
        status: "connected",
        detail: ownKeys
          ? `Bucket ${bucket}${where}.`
          : `Supabase Storage (default) · bucket ${bucket}.`,
      };
    },
  },
  {
    id: "turnstile",
    name: "Cloudflare Turnstile",
    category: "security",
    required: false,
    uses: "The captcha on sign-in, sign-up and guest checkout",
    docs: "TURNSTILE.md",
    action: {
      type: "env",
      vars: ["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"],
      where: "vercel",
    },
    links: (ctx) => [
      { label: "System → Authentication", href: AUTH_SETTINGS_PATH },
      ...supabaseDashboard(ctx, "auth/protection"),
    ],
    async status(ctx) {
      const siteKey = isSet(ctx, "NEXT_PUBLIC_TURNSTILE_SITE_KEY");
      const captcha = (await ctx.authSettings()).requireCaptcha;
      // Required in production while anonymous sign-in is on.
      let anonymous = false;
      try {
        anonymous = Boolean(
          (await ctx.supabaseAuth()).external.anonymous_users,
        );
      } catch {
        /* unknown: not required */
      }
      const required = anonymous && ctx.environment === "production";
      if (siteKey && captcha) {
        // The secret normally lives only in Supabase; when the app has it
        // too, Cloudflare says whether it's valid.
        const secret = ctx.env("TURNSTILE_SECRET_KEY");
        const valid = secret
          ? await turnstileSecretValid(ctx, secret)
          : "unknown";
        if (valid === "invalid") {
          return {
            status: "error",
            detail:
              "Cloudflare rejected TURNSTILE_SECRET_KEY: copy the secret again from Turnstile.",
            required,
          };
        }
        return {
          status: "connected",
          detail:
            valid === "valid"
              ? "Captcha is on for sign-in; Cloudflare accepted the secret key."
              : secret
                ? "Captcha is on for sign-in. Cloudflare didn't answer about the secret key."
                : "Captcha is on for sign-in. Its secret key lives in Supabase, so it isn't checked here.",
          required,
        };
      }
      if (captcha) {
        return {
          status: "error",
          detail: "Captcha is on but NEXT_PUBLIC_TURNSTILE_SITE_KEY isn't set.",
          required,
        };
      }
      return {
        status: "not-connected",
        detail: siteKey
          ? "Site key set; turn the captcha on in System → Authentication."
          : anonymous
            ? "Anonymous sign-in is on without a captcha."
            : "No captcha on sign-in.",
        required,
      };
    },
  },
  signIn("google", "Google", (s) => Boolean(s.external.google)),
  signIn("apple", "Apple", (s) => Boolean(s.external.apple)),
  signIn("facebook", "Facebook", (s) => Boolean(s.external.facebook)),
  signIn("sso", "SAML SSO", (s) => s.samlEnabled),
  {
    id: "sms",
    name: "Text Messages",
    category: "sign-in",
    required: false,
    uses: "The codes that verify a phone number at sign-up and log people in",
    docs: "CONNECTIONS.md#sms",
    action: { type: "settings", path: AUTH_SETTINGS_PATH },
    links: (ctx) => supabaseDashboard(ctx, "auth/providers"),
    async status(ctx) {
      const { phoneSignup = "off" } = await ctx.authSettings();
      const on = phoneSignup !== "off";
      let supabase: SupabaseAuthSettings;
      try {
        supabase = await ctx.supabaseAuth();
      } catch {
        return on
          ? { status: "unknown", detail: "Supabase Auth didn't answer." }
          : { status: "not-connected", detail: PHONE_OFF };
      }
      const provider = supabase.external.phone
        ? (SMS_PROVIDERS[supabase.smsProvider ?? ""] ??
          supabase.smsProvider ??
          "a provider")
        : null;
      if (!on) {
        return {
          status: "not-connected",
          detail: provider
            ? `Set up in Supabase (${provider}); turn Phone Number on in System → Authentication → Sign-Up.`
            : PHONE_OFF,
        };
      }
      if (!provider) {
        return {
          status: "error",
          detail:
            "On in System → Authentication but Supabase has no SMS provider: sign-up skips the phone step.",
        };
      }
      if (supabase.phoneAutoconfirm) {
        return {
          status: "error",
          detail:
            "Supabase accepts numbers without a code: turn on phone confirmations. Until then sign-up skips the phone step.",
        };
      }
      return {
        status: "connected",
        detail: `Supabase texts codes through ${provider}.`,
      };
    },
  },
  {
    id: "stripe",
    name: "Stripe",
    category: "payments",
    required: false,
    uses: "Checkout, subscriptions and invoices",
    docs: "STRIPE.md",
    action: { type: "install", slug: "billing-adapter-stripe" },
    async status(ctx) {
      const connector = ctx.connector("billing-adapter-stripe");
      if (!connector) {
        return {
          status: "not-installed",
          detail: "The Stripe Connector isn't installed.",
        };
      }
      const action: ConnectionAction = {
        type: "settings",
        path: connector.settingsPath ?? "/modules/billing-adapter-stripe",
      };
      if (!connector.enabled) {
        return {
          status: "disabled",
          detail: "The Stripe Connector is off.",
          action,
        };
      }
      if (!connector.state) return { status: "unknown", action };
      const state = await connector.state();
      return { status: state.status, detail: state.detail, action };
    },
  },
  {
    id: "expo-push",
    name: "Expo Push",
    category: "mobile",
    required: false,
    uses: "Push notifications to the iOS and Android app",
    docs: "NATIVE.md",
    action: { type: "env", vars: ["EXPO_PUBLIC_EAS_PROJECT_ID"], where: "env" },
    async status(ctx) {
      if (!isSet(ctx, "EXPO_PUBLIC_EAS_PROJECT_ID")) {
        return {
          status: "not-connected",
          detail: "Set the app's EAS project id to send push notifications.",
        };
      }
      const devices = await ctx.pushTokens().catch(() => null);
      return {
        status: "connected",
        detail:
          devices === null
            ? "EAS project set."
            : `EAS project set · ${devices} ${devices === 1 ? "device" : "devices"} registered.`,
      };
    },
  },
  {
    id: "mcp",
    name: "MCP and AI Chat",
    category: "integrations",
    required: false,
    uses: "AI clients (Claude, ChatGPT, Cursor) working in this site",
    docs: "MCP.md",
    action: { type: "settings", path: "/ai-agents" },
    async status(ctx) {
      const mcp = await ctx.mcp();
      if (!mcp.enabled) {
        return { status: "disabled", detail: "MCP_ENABLED=off." };
      }
      const n = mcp.clients.length;
      if (n === 0) {
        return { status: "connected", detail: "On; no clients connected yet." };
      }
      const names = mcp.clients.slice(0, 3).join(", ");
      return {
        status: "connected",
        detail: `${n} ${n === 1 ? "client" : "clients"}: ${names}${n > 3 ? ", …" : ""}.`,
      };
    },
  },
];

/** Connector modules the kit's own entries already cover → that entry. */
const CLAIMED_CONNECTORS: Record<string, string> = {
  "billing-adapter-stripe": "stripe",
};

/** The card (anchor) for an installed connector module. */
export function connectorCardId(slug: string): string {
  return CLAIMED_CONNECTORS[slug] ?? slug;
}

/* -------------------------------------------------------------------------- */
/* What modules bring                                                          */
/* -------------------------------------------------------------------------- */

/** One card per installed connector module (not covered by a kit entry). */
export function connectorDefs(connectors: ConnectorView[]): ConnectionDef[] {
  return connectors
    .filter((c) => !(c.slug in CLAIMED_CONNECTORS))
    .map((c) => ({
      id: c.slug,
      name: c.name,
      category: "integrations" as const,
      required: false,
      uses:
        c.parents.length > 0
          ? `Used by ${c.parents.join(", ")}`
          : "A connector module",
      docs: "MODULES.md#adapters",
      source: c.slug,
      action: c.settingsPath
        ? { type: "settings" as const, path: c.settingsPath }
        : { type: "none" as const, text: "It has no settings page." },
      async status(): Promise<ConnectionState> {
        if (!c.enabled) return { status: "disabled", detail: "Turned off." };
        if (!c.state) return { status: "unknown" };
        const state = await c.state();
        return {
          status: state.status,
          detail: state.detail ?? `Connects to ${state.service}.`,
        };
      },
    }));
}

/** The connections installed modules declare (manifest `admin.connections`). */
export function declaredDefs(
  declared: (ModuleConnectionDecl & { module: string })[],
  checks: Record<string, Record<string, ModuleConnectionCheck>>,
  enabled: (module: string) => boolean,
  runCheck: (check: ModuleConnectionCheck) => ReturnType<ModuleConnectionCheck>,
): ConnectionDef[] {
  return declared.map((d) => {
    const action: ConnectionAction = d.settingsPath
      ? { type: "settings", path: d.settingsPath }
      : d.envVars.length > 0
        ? { type: "env", vars: d.envVars, where: "vercel" }
        : { type: "none", text: "The module connects it." };
    return {
      id: `${d.module}:${d.id}`,
      name: d.name,
      category: d.category,
      required: d.required,
      uses: d.uses,
      docs: d.docs ?? "MODULES.md",
      source: d.module,
      action,
      async status(ctx): Promise<ConnectionState> {
        if (!enabled(d.module)) {
          return { status: "disabled", detail: "Its module is turned off." };
        }
        const check = d.check ? checks[d.module]?.[d.id] : undefined;
        if (check) {
          const result = await runCheck(check);
          return { status: result.status, detail: result.detail };
        }
        if (d.envVars.length > 0) {
          const missing = d.envVars.filter((name) => !ctx.env(name));
          return missing.length === 0
            ? { status: "connected", detail: `${d.envVars.join(", ")} set.` }
            : {
                status: "not-connected",
                detail: `${missing.join(", ")} not set.`,
              };
        }
        return { status: "unknown" };
      },
    };
  });
}

/** Connectors in the Dream catalog that aren't installed (the Available tab). */
export function availableDefs(
  available: AvailableConnector[],
): ConnectionDef[] {
  return available.map((a) => ({
    id: `available:${a.slug}`,
    name: a.name,
    category: "available" as const,
    required: false,
    uses: a.description ?? "A connector module",
    docs: "MODULES.md#adapters",
    source: a.slug,
    action: { type: "install" as const, slug: a.slug },
    // eslint-disable-next-line @typescript-eslint/require-await
    async status(): Promise<ConnectionState> {
      return { status: "not-installed" };
    },
  }));
}

/* -------------------------------------------------------------------------- */
/* Running a check                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Run one entry's status with a time limit. A check that is slow or throws
 * shows "Not Checked" (never a blank page, never the error's text, which
 * could carry a URL).
 */
export async function checkConnection(
  def: ConnectionDef,
  ctx: ConnectionContext,
  ms: number = CHECK_TIMEOUT_MS,
  onError?: (id: string, error: unknown) => void,
): Promise<ConnectionState> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ConnectionState>((resolve) => {
    timer = setTimeout(
      () =>
        resolve({
          status: "unknown",
          detail: "The check took too long. Check again.",
        }),
      ms,
    );
  });
  try {
    return await Promise.race([
      def.status(ctx).catch((error: unknown): ConnectionState => {
        onError?.(def.id, error);
        return { status: "unknown", detail: "Couldn't check right now." };
      }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function docsUrl(docs: string): string {
  return /^https?:\/\//.test(docs) ? docs : `${KIT_DOCS_URL}${docs}`;
}

/** An entry and its state, as the page shows it. */
export function toCard(
  def: ConnectionDef,
  state: ConnectionState,
  ctx: Pick<ConnectionContext, "environment"> & Partial<ConnectionContext>,
): ConnectionCard {
  const required =
    state.required ??
    (def.required === "production"
      ? ctx.environment === "production"
      : def.required);
  const links = ((): ConnectionLink[] => {
    try {
      return def.links ? def.links(ctx as ConnectionContext) : [];
    } catch {
      return [];
    }
  })();
  return {
    id: def.id,
    name: def.name,
    category: def.category,
    required,
    uses: def.uses,
    status: state.status,
    detail: state.detail ?? null,
    connectedBy: state.connectedBy ?? null,
    onBehalfOf: state.onBehalfOf ?? null,
    action: state.action ?? def.action,
    links,
    docs: docsUrl(def.docs),
    testEmail: def.testEmail ?? null,
    source: def.source ?? "kit",
  };
}

/** Every entry's card, checked in parallel. */
export async function buildCards(
  defs: ConnectionDef[],
  ctx: ConnectionContext,
  onError?: (id: string, error: unknown) => void,
): Promise<ConnectionCard[]> {
  const states = await Promise.all(
    defs.map((def) => checkConnection(def, ctx, CHECK_TIMEOUT_MS, onError)),
  );
  return defs.map((def, i) =>
    toCard(def, states[i] ?? { status: "unknown" }, ctx),
  );
}
