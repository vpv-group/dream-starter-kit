import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { BasePayload } from "payload";
import type { z } from "zod";

import type { Database } from "@acme/api";
import type { AuthSettings } from "@acme/app";

import type { PermissionMap, Viewer } from "./permissions";

/**
 * Server route contract for modules (docs/MODULES-PLAN.md §2).
 *
 * A module's `./server` entry (first line: `import "server-only"`) exports
 * `routes: ModRouteTable`. The host's catch-all dispatcher
 * (apps/nextjs/src/app/api/mod/[mod]/[[...route]]/route.ts) authenticates the
 * request (Supabase session cookie on web, `Authorization: Bearer` on native),
 * applies the shared rate limiter, checks the module is enabled, and only
 * then invokes the matching handler — module endpoints are authed +
 * rate-limited by construction (golden rule #6).
 */
/**
 * GitHub, as connected through the Meet Dream AI GitHub App (/admin →
 * Updates). The host mints a short-lived installation token for the ONE
 * connected repository; modules never see it. `api()` is limited to that
 * repository's issue and label endpoints (plus `GET ""`, the repo itself),
 * so a module can't push code or touch workflows.
 */
export interface ModHostGithub {
  /** Whether a token can be minted right now, and for which `owner/repo`. */
  status(): Promise<
    | { connected: true; repo: string }
    | { connected: false; reason: string; message: string }
  >;
  /**
   * Call `https://api.github.com/repos/<repo><path>`. `path` must be `""`
   * (GET only), or start with `/issues` or `/labels`; anything else is
   * answered 403 without contacting GitHub. 503 `github_not_connected`
   * when no token can be minted.
   */
  api(path: string, init?: RequestInit): Promise<Response>;
  /**
   * GitHub issue search scoped to the connected repo (`is:issue repo:<repo>`
   * are appended to `query`).
   */
  searchIssues(query: string, perPage?: number): Promise<Response>;
}

/** One MCP tool, as the host's in-process session lists it. */
export interface ModHostMcpTool {
  name: string;
  title?: string;
  description?: string;
  /** The tool's JSON Schema. */
  inputSchema: Record<string, unknown>;
  /** The tool says it only reads (`readOnlyHint`). Treat the rest as writes. */
  readOnly: boolean;
}

/** A tool call's result: its text, plus structured content when it has one. */
export interface ModHostMcpResult {
  text: string;
  structured?: unknown;
  isError: boolean;
}

/**
 * The kit's MCP tools (the ones `/mcp` serves, with every enabled module's),
 * connected in-process as the route's staff user. Payload access applies
 * exactly as in /admin, and each call is written to the audit log.
 */
export interface ModHostMcpSession {
  instructions?: string;
  tools: ModHostMcpTool[];
  call(name: string, args: Record<string, unknown>): Promise<ModHostMcpResult>;
  /** Close the session when the request is done. */
  close(): Promise<void>;
}

export interface ModHostMcp {
  /**
   * Connect as the route's user. `null` when they aren't staff (no
   * admin/editor/author role) or the MCP kill switch (`MCP_ENABLED=off`) is
   * set. `auditAction` names each call's audit row (e.g.
   * `chat.assistant.tool`). Kit ≥ 2.10 (absent before: check for it).
   */
  connect(opts: { auditAction: string }): Promise<ModHostMcpSession | null>;
}

export type ModWorkspaceRole = "owner" | "admin" | "member";

/** One invited address and what happened (the kit's invite result codes). */
export interface ModWorkspaceInviteOutcome {
  email: string;
  /** `sent`, `existing_account`, `send_failed`, `already_member`, `invalid`, `rate_limited`. */
  result: string;
  /** For `existing_account`: a link to share by hand. */
  link?: string;
}

/**
 * Workspaces, as the route's user (kit ≥ 2.11; docs/WORKSPACES.md →
 * Staff-managed workspaces). Every call runs the kit's SQL checks as that
 * user, so `create` and owner invites are staff-only, and the rest work for
 * the workspace's owners/admins or staff. Errors throw with the kit's error
 * code as `message` (e.g. `not_allowed`, `slug_unavailable`).
 */
export interface ModHostWorkspaces {
  /** Staff: a workspace with no owner yet; staff don't join it. */
  create(input: {
    name: string;
    slug?: string;
  }): Promise<{ id: string; name: string; slug: string }>;
  /**
   * Invite people by email (one Supabase email each). Staff may use `owner`:
   * the first to accept a workspace with no owner becomes its owner.
   */
  invite(input: {
    orgId: string;
    emails: string[];
    role: ModWorkspaceRole;
  }): Promise<ModWorkspaceInviteOutcome[]>;
  /** Change a member's role. */
  setRole(input: {
    orgId: string;
    userId: string;
    role: ModWorkspaceRole;
  }): Promise<void>;
}

/** One email a module sends through the app (`ctx.host.email`). */
export interface ModHostEmailMessage {
  /** One address. Send one email per recipient. */
  to: string;
  /** One line, 200 characters at most. */
  subject: string;
  /** The plain-text body (always sent, for clients that don't show HTML). */
  text: string;
  /** An HTML body, the module's own template. */
  html?: string;
}

/**
 * What happened to it. `not_configured`: the app has no SMTP server
 * (SMTP_HOST unset; locally that is Mailpit), so nothing was sent.
 * `invalid`: the message was refused before sending (bad address, empty or
 * multi-line subject, too long). `rate_limited`: the module used up its
 * budget. `failed`: the SMTP server refused it.
 */
export type ModHostEmailResult =
  | { sent: true }
  | {
      sent: false;
      reason: "not_configured" | "invalid" | "rate_limited" | "failed";
    };

/**
 * Transactional email with the module's own templates, through the app's
 * SMTP sender (SMTP_* env, the same one as the app's own notices). From the
 * app's sender address. Rate-limited per module and logged (module and
 * result, never the body).
 */
export interface ModHostEmail {
  send(message: ModHostEmailMessage): Promise<ModHostEmailResult>;
}

/** Host capabilities modules may use (never secrets). */
export interface ModHostServices {
  github: ModHostGithub;
  /**
   * The kit's MCP tools in-process (kit ≥ 2.10; routes only, for an
   * authenticated user). Used by the AI Chat admin assistant.
   */
  mcp?: ModHostMcp;
  /** Workspaces as the route's user (kit ≥ 2.11; routes only). */
  workspaces?: ModHostWorkspaces;
  /**
   * Send email through the app's SMTP sender (routes and public routes;
   * absent on older kits: check for it). docs/MODULES.md → Host services.
   */
  email?: ModHostEmail;
}

export interface ModRouteContext {
  /**
   * The authenticated, non-anonymous Supabase user. The dispatcher answers
   * 401 to anonymous sessions on these routes; flows that must serve
   * anonymous users belong in `publicRoutes`.
   */
  user: User;
  /** RLS-scoped client bound to the caller's session — queries run as the user. */
  supabase: SupabaseClient<Database>;
  /**
   * Route-pattern params. A wildcard key (`"GET /files/*"`, see
   * matchModRoute) puts the rest of the path in `params["*"]`; exact keys
   * get `{}`.
   */
  params: Record<string, string>;
  /**
   * Lazily resolve the host's Payload instance (for `getModuleSettings`,
   * Local API reads). Lazy so routes that never touch the CMS pay nothing.
   */
  getPayload: () => Promise<BasePayload>;
  /** Host services (GitHub via the Meet Dream AI App). */
  host: ModHostServices;
}

export type ModRouteHandler = (
  req: Request,
  ctx: ModRouteContext,
) => Response | Promise<Response>;

/**
 * Keys are `"METHOD /path"` strings, e.g. `"POST /stream"`, `"GET /ping"`.
 * The index route is `"GET /"`. A key ending in `/*` (`"GET /files/*"`)
 * matches every deeper path under that prefix (matchModRoute). Streaming
 * responses pass through the dispatcher untouched.
 */
export type ModRouteTable = Record<string, ModRouteHandler>;

/**
 * Context for PUBLIC module routes (`publicRoutes` export, manifest
 * `server.publicRoutes: true`): the dispatcher does NOT require a session —
 * `user` is null for anonymous callers — but still rate-limits (per user when
 * signed in, per IP otherwise) and gates on enablement. Reserve these for
 * flows that genuinely serve anonymous traffic (e.g. billing's guest
 * checkout) or verify their own caller — signature-checked webhooks (Stripe,
 * Slack), cron routes (`isCronRequest`). Everything else belongs in the
 * authed `routes` table (golden rule #6).
 */
export interface ModPublicRouteContext {
  /** The caller, when a session exists — null for anonymous requests. */
  user: User | null;
  /** Cookie/anon-scoped client — RLS still applies to every query. */
  supabase: SupabaseClient<Database>;
  params: Record<string, string>;
  getPayload: () => Promise<BasePayload>;
  /** Host services (GitHub via the Meet Dream AI App). */
  host: ModHostServices;
}

export type ModPublicRouteHandler = (
  req: Request,
  ctx: ModPublicRouteContext,
) => Response | Promise<Response>;

export type ModPublicRouteTable = Record<string, ModPublicRouteHandler>;

export const MOD_HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
] as const;
export type ModHttpMethod = (typeof MOD_HTTP_METHODS)[number];

/**
 * Find the handler for `METHOD path` in a route table: the exact key first,
 * else the longest wildcard key (`"METHOD /prefix/*"`) whose prefix the path
 * extends, with the rest of the path (decoded as the dispatcher received
 * it) in `params["*"]`. A wildcard never matches the bare prefix itself.
 * Used by the host's /api/mod dispatcher; pure, unit tested.
 */
export function matchModRoute<H>(
  table: Record<string, H> | undefined,
  method: string,
  path: string,
): { handler: H; params: Record<string, string>; key: string } | null {
  if (!table) return null;
  const exact = Object.hasOwn(table, `${method} ${path}`)
    ? table[`${method} ${path}`]
    : undefined;
  if (exact) return { handler: exact, params: {}, key: `${method} ${path}` };
  let best: { handler: H; prefix: string; key: string } | null = null;
  for (const [key, handler] of Object.entries(table)) {
    if (!key.startsWith(`${method} `) || !key.endsWith("/*")) continue;
    const prefix = key.slice(method.length + 1, -1); // keeps the trailing "/"
    if (
      path.length > prefix.length &&
      path.startsWith(prefix) &&
      (!best || prefix.length > best.prefix.length)
    ) {
      best = { handler, prefix, key };
    }
  }
  return best
    ? {
        handler: best.handler,
        params: { "*": path.slice(best.prefix.length) },
        key: best.key,
      }
    : null;
}

/* -------------------------------------------------------------------------- */
/* Per-route rate limits                                                        */
/* -------------------------------------------------------------------------- */

/** The dispatcher's default: one shared budget per user (or IP), 60/min. */
export const MOD_DEFAULT_RATE_LIMIT = { limit: 60, windowMs: 60_000 } as const;

/** A route's own rate limit (see withRateLimit). */
export interface ModRateLimit {
  /** Requests allowed per window. */
  limit: number;
  /** Window length in ms (default 60 s). */
  windowMs?: number;
  /**
   * Whose budget a request spends: `"user"` (default: the signed-in user,
   * else the IP), `"ip"`, or a function of the request — e.g. a hash of an
   * API key the handler verifies. A function returning null falls back to
   * `"user"`.
   */
  key?: "user" | "ip" | ((req: Request) => string | null);
}

const RATE_LIMIT = Symbol.for("acme.mod-kit.rate-limit");

/**
 * Give one route its own rate limit instead of the shared 60/min budget:
 * `"POST /webhook": withRateLimit(handler, false)` (no dispatcher limit — only
 * for callers the handler verifies itself, like a signed webhook) or
 * `withRateLimit(handler, { limit: 300, key: (req) => … })`. Returns a new
 * handler; the original is unchanged.
 */
export function withRateLimit<A extends unknown[], R>(
  handler: (...args: A) => R,
  rateLimit: ModRateLimit | false,
): (...args: A) => R {
  if (
    rateLimit &&
    (!Number.isInteger(rateLimit.limit) ||
      rateLimit.limit < 1 ||
      (rateLimit.windowMs !== undefined &&
        (!Number.isInteger(rateLimit.windowMs) || rateLimit.windowMs < 1)))
  ) {
    throw new Error(
      "withRateLimit: limit and windowMs must be positive integers",
    );
  }
  const wrapped = (...args: A) => handler(...args);
  Object.defineProperty(wrapped, RATE_LIMIT, { value: rateLimit });
  return wrapped;
}

/** The limit a route set with withRateLimit (undefined: the shared default). */
export function routeRateLimit(
  handler: unknown,
): ModRateLimit | false | undefined {
  if (typeof handler !== "function") return undefined;
  return (
    handler as unknown as Record<symbol, ModRateLimit | false | undefined>
  )[RATE_LIMIT];
}

/**
 * Which budget a request spends, for the dispatcher. null: no limit. A route
 * with its own limit gets its own bucket (`<route>|<who>`), so it neither
 * spends nor is starved by the shared budget.
 */
export function modRateLimitBucket(
  rateLimit: ModRateLimit | false | undefined,
  who: { route: string; userId: string | null; ip: string; req: Request },
): { bucket: string; limit: number; windowMs: number } | null {
  if (rateLimit === false) return null;
  const byUser = who.userId ?? `ip:${who.ip}`;
  if (!rateLimit) return { bucket: byUser, ...MOD_DEFAULT_RATE_LIMIT };
  const custom =
    typeof rateLimit.key === "function" ? rateLimit.key(who.req) : null;
  const id =
    custom !== null
      ? `key:${custom}`
      : rateLimit.key === "ip"
        ? `ip:${who.ip}`
        : byUser;
  return {
    bucket: `${who.route}|${id}`,
    limit: rateLimit.limit,
    windowMs: rateLimit.windowMs ?? MOD_DEFAULT_RATE_LIMIT.windowMs,
  };
}

/* -------------------------------------------------------------------------- */
/* Remote MCP server contributions (manifest `server.mcp: true`)               */
/* -------------------------------------------------------------------------- */

/**
 * Who is calling the MCP (Roles & Permissions, docs/ROLES.md). Staff connect
 * with any staff role holding `mcp.use`; Partner users (outside
 * collaborators limited to the records assigned to their partner company)
 * connect with a partner role holding `mcp.use`, kit ≥ 2.16. Modules decide
 * what each may do in `authorize`, and only modules that set
 * `ModMcpExtension.partners` are offered to partners at all.
 */
export interface ModMcpStaffPrincipal {
  kind: "staff";
  /** Supabase user id (same as `ModMcpContext.userId`). */
  userId: string;
  /** The caller's legacy CMS roles (admin / editor / author). */
  cmsRoles: string[];
  /** The caller's role key (kit_user_roles), kit ≥ 2.16. */
  role?: string;
  /** The caller's permission map, kit ≥ 2.16. */
  permissions?: PermissionMap;
}

/** A Partner user (kit ≥ 2.16). */
export interface ModMcpPartnerPrincipal {
  kind: "partner";
  userId: string;
  /** Their partner role key. */
  role: string;
  /** Their permission map (partner_ok keys only). */
  permissions: PermissionMap;
  /** Their partner company (organizations.kind = 'partner'). */
  partnerOrgId: string | null;
  /**
   * Always empty: partners hold no CMS roles. Present so code written for
   * the staff-only principal (`principal.cmsRoles`) keeps compiling.
   */
  cmsRoles: string[];
}

/** Every kind of caller. */
export type ModMcpPrincipal = ModMcpStaffPrincipal | ModMcpPartnerPrincipal;

/**
 * What a module's MCP tool runs with. The /mcp route has already verified the
 * OAuth token and that the caller is CMS staff (admin/editor/author).
 *
 * Two Supabase clients:
 * - `asCaller()` — a client signed in AS THE CALLER (a short-lived token for
 *   `userId`), so RLS, `auth.uid()` and every trigger behave exactly as in
 *   the module's own UI. Prefer it for anything the person could do in the
 *   app. Needs `SUPABASE_JWT_SECRET`; mark tools that use it `asCaller: true`
 *   so they're hidden (not broken) when it isn't set.
 * - `admin` — the SERVICE-ROLE client (bypasses RLS) for system work only.
 *   Tools using it must check permissions themselves and attribute writes to
 *   `userId`.
 */
export interface ModMcpContext<G = unknown> {
  /** The caller's Supabase user id. */
  userId: string;
  /** Who is calling (see ModMcpPrincipal). */
  principal: ModMcpPrincipal;
  /** The caller's `cms.users` row (id + roles) for Payload Local API calls. */
  cmsUser: { id: number | string; roles?: string[] | null } & Record<
    string,
    unknown
  >;
  payload: BasePayload;
  /** Service-role client — bypasses RLS. Server-only (golden rule #2). */
  admin: SupabaseClient<Database>;
  /**
   * A Supabase client acting as the caller (RLS applies). Throws when the
   * site has no `SUPABASE_JWT_SECRET`; see `callerAvailable`.
   */
  asCaller: () => SupabaseClient<Database>;
  /** Whether `asCaller()` can be used on this site. */
  callerAvailable: boolean;
  /**
   * What the module's `authorize` hook returned for this caller (undefined
   * when the module has no hook). Typically a role and a scope.
   */
  grant: G;
  /** Public app origin, for absolute links. */
  origin: string;
  host: ModHostServices;
}

export interface ModMcpTool<
  S extends z.ZodRawShape = z.ZodRawShape,
  G = unknown,
> {
  /** Must start with `<slug>_`, e.g. `feedback_search_posts`. */
  name: string;
  title: string;
  description: string;
  inputSchema: S;
  /**
   * MCP `readOnlyHint`. Declare it on every tool: anything not `true` is a
   * write, which a read-only (`mcp:read`) connection can't call.
   */
  readOnly?: boolean;
  /**
   * Deletes or overwrites data (MCP `destructiveHint`). Declare it on every
   * write; a tool that declares neither flag is advertised as destructive.
   */
  destructive?: boolean;
  /** Calling it again with the same arguments changes nothing more. */
  idempotent?: boolean;
  /**
   * Uses `ctx.asCaller()`. The tool is left out of the tool list when the
   * site can't mint caller tokens, instead of failing on every call.
   */
  asCaller?: boolean;
  /**
   * Whether this caller sees the tool at all, from the module's grant (e.g.
   * hide writes from a read-only role, admin tools from non-admins). The
   * database still enforces access; this keeps the tool list honest.
   */
  visible?: (grant: G) => boolean;
  /**
   * IDs to keep in the audit row for this call (never field values). By
   * default the kit keeps `id`, `ids` (count), `object`, `project`, `slug`.
   */
  auditRefs?: (
    args: Record<string, unknown>,
    result: unknown,
  ) => Record<string, string>;
  /** Return any JSON-serializable value; throw to report an error. */
  run: (
    args: z.infer<z.ZodObject<S>>,
    ctx: ModMcpContext<G>,
  ) => Promise<unknown>;
}

/** Typed helper: infers `args` from `inputSchema`. */
export function defineMcpTool<S extends z.ZodRawShape, G = unknown>(
  tool: ModMcpTool<S, G>,
): ModMcpTool {
  return tool as unknown as ModMcpTool;
}

/**
 * A Payload collection the MCP's generic content tools (list_collections,
 * *_content, search/fetch) may operate on. Access is still enforced by the
 * collection's own Payload rules, as the calling staff user.
 */
export interface ModMcpCollection {
  slug: string;
  label: string;
  group: string;
  titleField: string;
  searchFields: string[];
  publicPath?: (doc: Record<string, unknown>) => string | null;
  chatgptSearch?: boolean;
}

export interface ModMcpExtension {
  tools?: ModMcpTool[];
  collections?: ModMcpCollection[];
  /** One sentence appended to the server's instructions. */
  instructions?: string;
  /**
   * Decide what this caller may do in the module, once per request. Return a
   * grant (passed to every tool as `ctx.grant` and to `visible`), or null to
   * contribute no tools for this caller. `grant` is undefined in the context
   * passed here. Without the hook every tool is offered (and `grant` is
   * undefined).
   */
  authorize?: (ctx: ModMcpContext) => Promise<unknown>;
  /**
   * True when `authorize` understands partner principals (kit ≥ 2.16): only
   * then are this module's tools offered to Partner callers, and its
   * `authorize` must return a grant limited to their records (or null).
   */
  partners?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Adapters — modules that plug into another module's extension point          */
/* (manifest `adapter.for`, or `adapters[].for` for a connector serving        */
/* several modules). The target calls OUT to them; it never imports its        */
/* adapters. The generated server + payload registries register every          */
/* installed adapter here at load time (idempotent). A multi-target            */
/* connector's `./server` exports `adapters: { <target>: contract }`; its      */
/* loader picks the target's entry, so `getModAdapters` reads the same.        */
/* -------------------------------------------------------------------------- */

export interface ModAdapterEntry<T = unknown> {
  /** The adapter module's slug, e.g. "billing-adapter-stripe". */
  slug: string;
  /**
   * Its `./server` `adapter` export, or `adapters[target]` for a connector
   * serving several modules (the target's contract).
   */
  adapter: T;
}

/**
 * How the generated registries hand adapters over: a lazy loader per adapter
 * (`() => import("<pkg>/server")`). Lazy because the Payload registry is also
 * loaded by the Payload CLI (migrate, gen-types) in plain Node, where an
 * adapter's `server-only` entry must not be evaluated.
 */
export interface ModAdapterLoader {
  slug: string;
  load: () => Promise<{ adapter?: unknown }>;
}

const ADAPTERS_KEY = Symbol.for("acme.mod-kit.adapters");
interface AdapterStore {
  loaders: Map<string, ModAdapterLoader[]>;
  resolved: Map<string, Promise<ModAdapterEntry[]>>;
}

/**
 * One store per process, shared across bundles: Next can evaluate the same
 * module in several graphs (route handlers, Payload config), so a plain
 * module-level Map could exist twice. globalThis keeps them in agreement.
 */
function adapterStore(): AdapterStore {
  const g = globalThis as { [ADAPTERS_KEY]?: AdapterStore };
  g[ADAPTERS_KEY] ??= { loaders: new Map(), resolved: new Map() };
  return g[ADAPTERS_KEY];
}

/**
 * Register adapters by target slug — called by the generated registries
 * (`modAdapterLoaders`). Replaces the target's list, so re-running is
 * harmless.
 */
export function registerModAdapters(
  byTarget: Record<string, ModAdapterLoader[]>,
): void {
  const store = adapterStore();
  for (const [target, loaders] of Object.entries(byTarget)) {
    store.loaders.set(target, [...loaders]);
    store.resolved.delete(target);
  }
}

/**
 * The installed adapters for a target module, in slug order (loaded once per
 * process). Runtime enable/disable is the caller's call: contract methods
 * should check their own settings (e.g. an `enabled` toggle), and the host's
 * `kit-modules.enabled` gates the adapter's own routes.
 */
export async function getModAdapters<T>(
  target: string,
): Promise<ModAdapterEntry<T>[]> {
  const store = adapterStore();
  let pending = store.resolved.get(target);
  if (!pending) {
    const loaders = store.loaders.get(target) ?? [];
    pending = Promise.all(
      loaders.map(async (l) => ({
        slug: l.slug,
        adapter: (await l.load()).adapter,
      })),
    ).then((rows) => rows.filter((r) => r.adapter !== undefined));
    // A failed load (e.g. an adapter evaluated outside Next) is retried on
    // the next call instead of being cached.
    pending.catch(() => store.resolved.delete(target));
    store.resolved.set(target, pending);
  }
  return (await pending) as ModAdapterEntry<T>[];
}

/**
 * The contract a module's `./server` exports for `target`: `adapters[target]`
 * for a connector serving several modules, else its single `adapter`. The
 * generated loaders of multi-target connectors call it.
 */
export function pickModAdapter(
  mod: unknown,
  target: string,
): { adapter?: unknown } {
  const m = mod as {
    adapters?: Record<string, unknown>;
    adapter?: unknown;
  } | null;
  return { adapter: m?.adapters?.[target] ?? m?.adapter };
}

/** Test helper: register already-loaded adapters for a target. */
export function setModAdaptersForTest(
  target: string,
  entries: ModAdapterEntry[],
): void {
  registerModAdapters({
    [target]: entries.map((e) => ({
      slug: e.slug,
      load: () => Promise.resolve({ adapter: e.adapter }),
    })),
  });
}

/* -------------------------------------------------------------------------- */
/* Services — functions a module exposes to the HOST (manifest               */
/* `server.services`), surfaced as the generated `modServices[slug]`.          */
/* -------------------------------------------------------------------------- */

/** A module's `services` export: plain async functions, typed by the module. */
export type ModServices = Record<string, (...args: never[]) => unknown>;

const SERVICES_KEY = Symbol.for("acme.mod-kit.services");

/**
 * Register the installed modules' `services` (the generated server registry
 * calls this with `modServices`, kit ≥ 2.21). Replaces the table, so
 * re-running is harmless.
 */
export function registerModServices(
  table: Record<string, ModServices | undefined>,
): void {
  (globalThis as { [SERVICES_KEY]?: Record<string, ModServices | undefined> })[
    SERVICES_KEY
  ] = { ...table };
}

/**
 * Another module's `services`, or null when it isn't installed (or no
 * registry has run: tests, CLIs). The module → module seam for a dependency
 * that is OPTIONAL: a connector can't import a target it doesn't `require`
 * (a workspace dependency on an absent module breaks `pnpm install`), so it
 * calls e.g. chat's `handleChannelMessage` through
 * `getModServices<ChatServices>("chat")` and degrades on null. The module
 * types `T` itself (a structural copy of the target's contract).
 */
export function getModServices<T = ModServices>(slug: string): T | null {
  const table = (
    globalThis as { [SERVICES_KEY]?: Record<string, ModServices | undefined> }
  )[SERVICES_KEY];
  return (table?.[slug] as T | undefined) ?? null;
}

/**
 * Every installed module that has `services`, as `[slug, services]` pairs
 * sorted by slug. For a seam where any module may offer something (e.g.
 * AI Chat asks each one for `chatTools`) instead of one named target.
 * Installed, not enabled: a module staff switched off in /admin → Modules is
 * still listed, so the caller skips those with the host service
 * `getHostServices()?.isModuleEnabled(slug)`.
 */
export function listModServices<T = ModServices>(): [string, T][] {
  const table = (
    globalThis as { [SERVICES_KEY]?: Record<string, ModServices | undefined> }
  )[SERVICES_KEY];
  return Object.entries(table ?? {})
    .filter((e): e is [string, ModServices] => e[1] != null)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slug, services]) => [slug, services as T]);
}

/** Test helper: set (or with `null`, clear) one module's services. */
export function setModServicesForTest(
  slug: string,
  services: ModServices | null,
): void {
  const g = globalThis as {
    [SERVICES_KEY]?: Record<string, ModServices | undefined>;
  };
  const table = { ...(g[SERVICES_KEY] ?? {}) };
  if (services) table[slug] = services;
  else delete table[slug];
  g[SERVICES_KEY] = table;
}

/* -------------------------------------------------------------------------- */
/* Connector broker — the host's link to meetdream.com for OAuth connections   */
/* brokered by the Meet Dream AI apps (GitHub today, Stripe, …). The host      */
/* registers it at load (it holds the site license key); modules only see      */
/* this interface, never the key.                                              */
/* -------------------------------------------------------------------------- */

export type ConnectorResult<T> =
  | ({ status: "ok" } & T)
  | { status: "no_key" | "not_connected" | "error"; message: string };

/** A site's connection to a provider through Meet Dream (e.g. Stripe Connect). */
export interface ConnectorStatus {
  /** The provider account this site acts as, e.g. a Stripe `acct_…`. */
  accountId: string;
  /** Account display name, when the provider exposes one. */
  accountName?: string | null;
  livemode?: boolean | null;
  /**
   * Public (client-safe) key the browser uses with `accountId` — for Stripe
   * Connect, the PLATFORM's publishable key (direct charges load Stripe.js
   * with `{ stripeAccount: accountId }`).
   */
  publishableKey?: string | null;
  /** The account can take payments (onboarding finished). */
  ready?: boolean;
  /** Where the owner finishes onboarding while it isn't `ready`. */
  onboardingUrl?: string | null;
}

/**
 * The host's link to meetdream.com for connections brokered by the Meet
 * Dream platforms (GitHub for updates, Stripe for billing). Modules never see
 * the site license key or any provider secret: Meet Dream keeps the
 * provider credentials and performs this site's provider API calls itself
 * (`forward`), scoped to the site's own connected account.
 */
export interface ConnectorBroker {
  /** Start connecting; the browser opens `url` and returns to `returnTo`. */
  startConnect(
    target: string,
    returnTo: string,
    opts?: { mode?: "test" | "live" },
  ): Promise<ConnectorResult<{ url: string }>>;
  /** The site's connection to `target`. */
  status(
    target: string,
  ): Promise<ConnectorResult<{ connection: ConnectorStatus }>>;
  /**
   * One provider API request made by Meet Dream on this site's behalf
   * (`path` is the provider's, e.g. `/v1/products`). Returns the provider's
   * response unchanged; rejects only when Meet Dream can't be reached.
   */
  forward(
    target: string,
    path: string,
    init: { method: string; headers?: Record<string, string>; body?: string },
  ): Promise<Response>;
  /**
   * Where Meet Dream delivers the provider's events for this site, and the
   * secret it signs them with (in the provider's own signature format).
   */
  setWebhookTarget(
    target: string,
    url: string,
  ): Promise<ConnectorResult<{ secret: string }>>;
  /** Stop brokering `target` for this site. */
  disconnect(target: string): Promise<ConnectorResult<object>>;
  /**
   * GitHub repositories granted for issue sync (kit ≥ 2.6). Optional: a
   * host built before it has none, so callers degrade to "not connected".
   */
  githubSync?: GithubSyncBroker;
  /**
   * Slack workspaces granted to the Slack connector (kit ≥ 2.21): lists for
   * the Projects sync hub and one workspace for AI Chat. Optional: a host
   * built before it has none, so callers degrade to "not connected".
   */
  slack?: SlackSyncBroker;
}

/** A repository the site's owner granted for sync on meetdream.com. */
export interface GithubSyncRepo {
  /** `owner/name`. */
  repo: string;
  repoId: string;
  installationId: string;
}

export interface GithubSyncToken {
  /** Installation token for ONE granted repository (issues, not code). */
  token: string;
  /** ISO time it expires (about an hour). */
  expiresAt: string;
  repo: string;
  /** What GitHub granted, e.g. `{ issues: "write", metadata: "read" }`. */
  permissions: Record<string, string>;
}

/**
 * Issue sync with GitHub through the Meet Dream AI App (docs/MODULES.md →
 * Connections). The site's owner grants repositories on meetdream.com; the
 * module then gets one-hour tokens for those repositories only, and
 * meetdream.com forwards their webhooks to `forwardPath`, signed
 * `X-Dream-Signature: sha256=<HMAC-SHA256 of the body with forwardSecret>`.
 */
export interface GithubSyncBroker {
  /**
   * Start granting repositories. The browser opens `url` (GitHub sign-in,
   * then a repository picker) and returns to `returnTo?github=sync-connected`.
   * `forwardPath` is the module route that receives forwarded webhooks
   * (`/api/mod/<slug>/…`).
   */
  startGrant(
    returnTo: string,
    forwardPath: string,
  ): Promise<ConnectorResult<{ url: string }>>;
  /** Granted repositories and the forwarding secret (null before a grant). */
  access(): Promise<
    ConnectorResult<{
      repos: GithubSyncRepo[];
      forwardPath: string | null;
      forwardSecret: string | null;
    }>
  >;
  /** A token for one granted repository (cached until 5 minutes before expiry). */
  token(repo: string): Promise<ConnectorResult<{ token: GithubSyncToken }>>;
  /** Stop syncing a repository (revokes its grant on meetdream.com). */
  revoke(repo: string): Promise<ConnectorResult<{ revoked: boolean }>>;
}

/** A Slack list granted for sync (a channel or Slack List the site syncs). */
export interface SlackSyncList {
  listId: string;
  /** The Slack workspace (`T…`). */
  teamId: string;
  name: string;
}

/** What the site's owner granted on meetdream.com for Slack. */
export interface SlackSyncAccess {
  /** Lists granted for the Projects sync hub. */
  lists: SlackSyncList[];
  /** The workspace AI Chat answers in, or null before that grant. */
  chat: { teamId: string } | null;
  /** The Meet Dream Slack app's bot user in the workspace (ignore its own messages). */
  botUserId: string | null;
  /** The projects part's forwarding (kept for hosts before parts). */
  forwardPath: string | null;
  forwardSecret: string | null;
  /** Canvases granted for notes sync (empty from older brokers). */
  canvases: { teamId: string; canvasId: string; name: string }[];
  /** Channels granted for huddle notes and posting (empty from older brokers). */
  channels: {
    teamId: string;
    channelId: string;
    name: string;
    huddles: boolean;
    notify: boolean;
  }[];
  /** Forwarding per part (older brokers send none: use forwardPath). */
  parts: Partial<
    Record<SlackSyncPart, { forwardPath: string; forwardSecret: string }>
  >;
}

/** What a Slack grant is for: Lists, AI Chat, canvas notes or huddles. */
export type SlackSyncPart = "projects" | "chat" | "notes" | "huddles";

/**
 * Where a brokered Slack call acts: a List, a canvas, a huddle file, a
 * channel, or the workspace itself (user and channel lookups).
 */
export type SlackSyncScope =
  | { listId: string }
  | { canvasId: string }
  | { teamId: string; fileId: string }
  | { channel: string; teamId: string }
  | { teamId: string };

/**
 * Slack through the Meet Dream Slack app (docs/MODULES.md → Slack sync).
 * Meet Dream holds the bot token: the module asks it to make Slack Web API
 * calls for a granted list or chat workspace (`call`), and meetdream.com
 * forwards Slack's events to `forwardPath`, signed like GitHub's
 * (`X-Dream-Signature: sha256=<HMAC-SHA256 of the body with forwardSecret>`).
 */
export interface SlackSyncBroker {
  /**
   * Start granting. The browser opens `url` (Slack sign-in and install) and
   * returns to `returnTo?slack=sync-connected`. `part` says what is granted:
   * lists for Projects, the workspace for AI Chat, canvases for notes, or
   * channels for huddle notes.
   */
  startGrant(
    returnTo: string,
    forwardPath: string,
    part: SlackSyncPart,
  ): Promise<ConnectorResult<{ url: string }>>;
  /** Granted lists, the chat workspace and the forwarding secret. */
  access(): Promise<ConnectorResult<SlackSyncAccess>>;
  /**
   * One Slack Web API call (`method`, e.g. `chat.postMessage`) made by Meet
   * Dream for a granted list, or for a channel of the granted chat workspace.
   * `data` is Slack's response body.
   */
  call(
    scope: SlackSyncScope,
    method: string,
    args: Record<string, unknown>,
  ): Promise<ConnectorResult<{ data: unknown }>>;
  /** Stop syncing a list (revokes its grant on meetdream.com). */
  revoke(listId: string): Promise<ConnectorResult<{ revoked: boolean }>>;
}

const BROKER_KEY = Symbol.for("acme.mod-kit.connector-broker");

/** Called once by the host (it owns the site key + meetdream.com client). */
export function registerConnectorBroker(broker: ConnectorBroker): void {
  (globalThis as { [BROKER_KEY]?: ConnectorBroker })[BROKER_KEY] = broker;
}

/**
 * The host's broker, or null when none is registered (tests, CLIs, or a host
 * built before kit 2.6) — callers degrade to "not connected".
 */
export function getConnectorBroker(): ConnectorBroker | null {
  return (globalThis as { [BROKER_KEY]?: ConnectorBroker })[BROKER_KEY] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Host services — server-side core helpers a module's RSC pages may need      */
/* (the viewer's RLS session, the auth settings, the brand name). Module pages */
/* can't import host code, so the host registers these once at load, next to  */
/* the connector broker; a module calls getHostServices() and handles null.    */
/* -------------------------------------------------------------------------- */

export interface HostServices {
  /** The viewer's Supabase client (cookie session, RLS applies). */
  getSessionClient(): Promise<SupabaseClient<Database>>;
  /** The staff-configured auth settings (`authentication-settings` global). */
  getAuthSettings(): Promise<AuthSettings>;
  /** Site branding; `appName` at least. */
  getBranding(): Promise<{ appName: string }>;
  /**
   * Whether the user behind `supabase` (an RLS session client, e.g. a route's
   * `ctx.supabase`) holds a paid plan — billing's entitlement when billing is
   * installed, else never premium. Fails closed. Kit ≥ 2.10; optional so a
   * module checks for it.
   */
  getViewerEntitlement?(
    supabase: SupabaseClient<Database>,
  ): Promise<{ isPremium: boolean; isLoggedIn: boolean }>;
  /**
   * The same answer for a named account, for server work done on their behalf
   * where there is no session (a linked chat contact messaging from Slack).
   * Optional; fails closed.
   */
  getUserEntitlement?(
    userId: string,
  ): Promise<{ isPremium: boolean; isLoggedIn: boolean }>;
  /**
   * The signed-in person (Roles & Permissions, docs/ROLES.md): role, kind
   * (staff / partner / member), permission map, partner company and the
   * partner company staff are previewing. Pass a route's `ctx.supabase`, or
   * nothing for the page's cookie session. Null when signed out. Kit ≥ 2.16;
   * optional so a module checks for it (use `can`/`viewerCan` from
   * `@acme/mod-kit/permissions` on the result).
   */
  getViewer?(supabase?: SupabaseClient<Database>): Promise<Viewer | null>;
  /**
   * Whether a module is installed and switched on in /admin → Modules (the
   * check the host runs before a module's own routes and MCP tools). For a
   * seam that calls into ANY module (`listModServices`): skip the ones staff
   * switched off. Kit ≥ 2.21.21; optional so a module checks for it.
   */
  isModuleEnabled?(slug: string): Promise<boolean>;
}

const HOST_SERVICES_KEY = Symbol.for("acme.mod-kit.host-services");

/** Called once by the host when its server code loads. */
export function registerHostServices(services: HostServices): void {
  (globalThis as { [HOST_SERVICES_KEY]?: HostServices })[HOST_SERVICES_KEY] =
    services;
}

/** The host's services, or null when none are registered (tests, CLIs). */
export function getHostServices(): HostServices | null {
  return (
    (globalThis as { [HOST_SERVICES_KEY]?: HostServices })[HOST_SERVICES_KEY] ??
    null
  );
}
