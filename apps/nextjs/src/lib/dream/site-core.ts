import { isIP } from "node:net";
import { z } from "zod/v4";

import type { SiteEnvironment } from "./site-kind";
import { siteKindSchema } from "./site-kind";

export type { SiteEnvironment } from "./site-kind";
export { SITE_ENVIRONMENTS, siteKindSchema } from "./site-kind";

/**
 * Free site license (docs/MODULES.md → Site license): this deployment
 * registers its domain with the Dream registry (meetdream.com) and gets a
 * free SITE license key — kit updates + free modules for life. The founder
 * can later put their meetdream.com plan on the site; they never have to
 * create or paste a key themselves.
 *
 * Pure core: no env, no Payload, no `server-only`, injected fetch — so it's
 * unit tested directly (site-core.test.ts). `site.ts` wires it to the app.
 *
 * Flow (the registry side is meet-dream docs/PAID-MODULES.md → Sites):
 *   1. POST {registry}/sites/challenge {domain}      → signed challenge
 *   2. store its nonce; /.well-known/dream-site.json serves it
 *   3. POST {registry}/sites/register {challenge, ...SiteReport}
 *      → the registry fetches the nonce from this domain, then returns
 *        the site key once
 *   4. daily: POST {registry}/sites/heartbeat (site key) {...SiteReport};
 *      a 401 (key rotated/revoked) re-registers.
 *
 * Both calls send one body, `SiteReport` (below): nothing else about the
 * site ever goes into them.
 *
 * Per-deploy previews (VERCEL_ENV=preview) never register or check in: they
 * usually share the production database, so a preview registering itself
 * would replace the production site's key in the shared `dream-site` global.
 * `*.vercel.app` hosts are not skipped in general — a new project's
 * production URL is `<project>.vercel.app` until a custom domain is added.
 */

export const DREAM_SITE_GLOBAL = "dream-site";
export const DAY_MS = 24 * 60 * 60_000;

export interface DreamSiteState {
  nonce?: string | null;
  licenseKey?: string | null;
  licenseKeyPrefix?: string | null;
  domain?: string | null;
  registeredAt?: string | null;
  lastReportedAt?: string | null;
  lastAttemptAt?: string | null;
  lastError?: string | null;
  /** What the registry says this site is (`production`, `staging`, …). */
  siteKind?: string | null;
  /** Where the license comes from (`owner`, `assigned`, `free`, …). */
  licenseSource?: string | null;
  /** When the license ends, if it does (ISO). */
  licenseUntil?: string | null;
  /** For a staging site: the production site it belongs to. */
  productionDomain?: string | null;
}

/** The registry's details about this site, as kept on `dream-site`. */
export type SiteRegistryDetails = Pick<
  DreamSiteState,
  "siteKind" | "licenseSource" | "licenseUntil" | "productionDomain"
>;

/** A registry code: lower case, short, safe to keep and compare. */
const CODE = /^[a-z][a-z0-9_-]{0,39}$/;
const code = (v: unknown): string | null =>
  typeof v === "string" && CODE.test(v) ? v : null;

/**
 * What register (201) and the check-in (200) reply about the site. Every
 * field is optional and unknown fields are ignored, so an older registry
 * (none of them) and a newer one (more of them) both work. A field with
 * the wrong type is dropped, never an error.
 */
export const registryReplySchema = z
  .object({
    kind: z.unknown().optional(),
    licenseSource: z.unknown().optional(),
    licenseUntil: z.unknown().optional(),
    productionSite: z.unknown().optional(),
  })
  .passthrough();

/**
 * The details to store from a registry reply, or null when the reply has
 * none of them (an older registry: keep what's stored). When it has any,
 * all four are set, so a detail the registry stops sending is cleared.
 * `licenseSource: null` means the free license (stored as `free`); unknown
 * kinds and sources are kept as codes and shown generically.
 */
export function registryDetailsFromReply(
  reply: unknown,
): SiteRegistryDetails | null {
  const parsed = registryReplySchema.safeParse(reply);
  if (!parsed.success) return null;
  const r = parsed.data;
  const has = (key: string) => Object.hasOwn(r, key);
  if (!["kind", "licenseSource", "licenseUntil", "productionSite"].some(has)) {
    return null;
  }
  const until =
    typeof r.licenseUntil === "string" ? Date.parse(r.licenseUntil) : NaN;
  const production =
    typeof r.productionSite === "object" && r.productionSite !== null
      ? (r.productionSite as { domain?: unknown }).domain
      : undefined;
  return {
    siteKind: code(r.kind),
    licenseSource:
      has("licenseSource") && r.licenseSource === null
        ? "free"
        : code(r.licenseSource),
    licenseUntil: Number.isFinite(until) ? new Date(until).toISOString() : null,
    productionDomain:
      typeof production === "string"
        ? publicDomain(`https://${production}`)
        : null,
  };
}

/** Most staff emails one report carries (the people query's limit). */
export const MAX_REPORTED_STAFF = 200;

export interface SiteStaffMember {
  email: string;
  /** Owner or Admin role (or a custom role based on one). */
  admin: boolean;
}

export interface SitePeople {
  /** The person with the Owner role; else the earliest admin. */
  owner: string | null;
  /** Other admins/editors, each with whether they are an admin. */
  staff: SiteStaffMember[];
}

/**
 * Owner and staff from `cms.users` rows (admins and editors, oldest
 * first). The owner is the earliest user whose `role` is `owner`, so a
 * founder who hands the Owner role on and stays as an admin stops being
 * reported as the owner. Without one (rows from before roles, or the
 * Owner missing from the rows) it is the earliest admin. Everyone else is
 * staff, with `admin` set for the legacy "admin" role (Owner and Admin
 * roles).
 */
export function peopleFromUsers(
  users: readonly {
    email?: string | null;
    role?: string | null;
    roles?: readonly string[] | null;
  }[],
): SitePeople {
  const owner =
    users.find((u) => u.role === "owner" && u.email) ??
    users.find((u) => u.roles?.includes("admin") && u.email);
  return {
    owner: owner?.email ?? null,
    staff: users.flatMap((u) =>
      u !== owner && u.email
        ? [{ email: u.email, admin: u.roles?.includes("admin") ?? false }]
        : [],
    ),
  };
}

/**
 * The one body register and the daily check-in send (docs/MODULES.md →
 * Site license). Strict: building a report with any other key fails, so
 * nothing is added to what a site shares without changing this schema and
 * its docs. The site license key travels only as the check-in's
 * `X-Dream-License-Key` header, never in the body.
 */
export const siteReportSchema = z.strictObject({
  /** This deployment's public host. */
  domain: z.string().min(1),
  /** `DREAM_SITE_KIND`, else derived from `VERCEL_ENV` (siteEnvironment). */
  environment: siteKindSchema,
  /** The kit version (root package.json / KIT_VERSION). */
  kitVersion: z.string().min(1),
  /** "owner/name" from the host's git metadata, when known. */
  repo: z.string().min(1).optional(),
  /** The Owner (else the earliest admin), on every report so a change is seen. */
  owner: z.strictObject({ email: z.string().min(1) }),
  /** Other admins and editors, with whether each is an admin. */
  staff: z
    .array(z.strictObject({ email: z.string().min(1), admin: z.boolean() }))
    .max(MAX_REPORTED_STAFF),
});
export type SiteReport = z.infer<typeof siteReportSchema>;

/**
 * What this deployment reports itself as: `DREAM_SITE_KIND` when set;
 * otherwise `production` for `VERCEL_ENV=production`, or for a deployment
 * off Vercel (no `VERCEL_ENV`) on a public domain (self-hosted); anything
 * else is `development`. Previews never report at all
 * (registrationSkipReason), so they never reach this.
 */
export function siteEnvironment({
  siteKind,
  vercelEnv,
  domain,
}: {
  siteKind?: SiteEnvironment | null;
  vercelEnv?: string | null;
  domain: string | null;
}): SiteEnvironment {
  if (siteKind) return siteKind;
  if (vercelEnv === "production") return "production";
  if (!vercelEnv && domain) return "production";
  return "development";
}

/** Build the check-in body (throws if it would carry anything else). */
export function buildSiteReport(input: {
  domain: string;
  environment: SiteEnvironment;
  kitVersion: string;
  repo: string | null;
  owner: string;
  staff: SiteStaffMember[];
}): SiteReport {
  return siteReportSchema.parse({
    domain: input.domain,
    environment: input.environment,
    kitVersion: input.kitVersion,
    ...(input.repo ? { repo: input.repo } : {}),
    owner: { email: input.owner },
    staff: input.staff
      .slice(0, MAX_REPORTED_STAFF)
      .map((s) => ({ email: s.email, admin: s.admin })),
  });
}

export interface SiteSyncDeps {
  /** Registry base, e.g. https://www.meetdream.com/api/mod/modules/v1 */
  registry: string;
  /** This deployment's public host, or null (local/dev → never registers). */
  domain: string | null;
  /** DREAM_TELEMETRY !== "off". */
  telemetry: boolean;
  /** VERCEL_ENV ("production" | "preview" | "development"), if on Vercel. */
  vercelEnv?: string | null;
  /** DREAM_SITE_KIND: overrides the environment derived from VERCEL_ENV. */
  siteKind?: SiteEnvironment | null;
  kitVersion: string;
  repo: string | null;
  people: () => Promise<SitePeople>;
  load: () => Promise<DreamSiteState>;
  save: (patch: Partial<DreamSiteState>) => Promise<void>;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export type SiteSyncResult =
  | {
      status: "skipped";
      reason: SiteSkipReason | "throttled" | "no_owner";
    }
  | { status: "registered"; keyPrefix: string }
  | { status: "reported" }
  | { status: "error"; message: string };

/** Why a deployment never talks to the registry (before any state is read). */
export type SiteSkipReason = "opted_out" | "preview" | "no_public_domain";

/**
 * Whether this deployment may register and check in at all: never with
 * DREAM_TELEMETRY=off, never from a Vercel preview, never without a public
 * domain. Null = go ahead.
 */
export function registrationSkipReason({
  telemetry,
  vercelEnv,
  domain,
}: {
  telemetry: boolean;
  vercelEnv?: string | null;
  domain: string | null;
}): SiteSkipReason | null {
  if (!telemetry) return "opted_out";
  if (vercelEnv === "preview") return "preview";
  if (!domain) return "no_public_domain";
  return null;
}

const RESERVED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".test",
  ".example",
  ".invalid",
];

/**
 * The public hostname of a site URL, or null when it can't be reached from
 * the internet (localhost, IPs, reserved TLDs) — those never register.
 */
export function publicDomain(siteUrl: string): string | null {
  let host: string;
  try {
    host = new URL(siteUrl).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
  if (!host.includes(".") || host === "localhost") return null;
  if (isIP(host.replace(/^\[|\]$/g, "")) !== 0) return null;
  if (RESERVED_SUFFIXES.some((s) => host.endsWith(s))) return null;
  return host;
}

class RegistryCallError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(
  fetchImpl: typeof fetch,
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new RegistryCallError(
      0,
      `registry unreachable (${(err as Error).message})`,
    );
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    // The registry's error shape is { error: code, code, message } — `error`
    // repeats the machine code; the human sentence is in `message`.
    const str = (v: unknown) => (typeof v === "string" && v ? v : null);
    const code = str(json.code) ?? str(json.error) ?? `http_${res.status}`;
    const errorText = str(json.error);
    const msg =
      str(json.message) ??
      (errorText && errorText !== code ? errorText : null) ??
      "request failed";
    throw new RegistryCallError(res.status, `${code}: ${msg}`);
  }
  return json as T;
}

interface Challenge {
  domain: string;
  nonce: string;
  expiresAt: number;
  signature: string;
}

/**
 * Register or report in. Never throws — problems land in `lastError` and
 * the result. `force` skips the throttle (first seed); otherwise at most one
 * attempt per `minIntervalMs`.
 */
export async function syncSite(
  deps: SiteSyncDeps,
  opts: { force?: boolean; minIntervalMs?: number } = {},
): Promise<SiteSyncResult> {
  const skip = registrationSkipReason(deps);
  if (skip) return { status: "skipped", reason: skip };
  const domain = deps.domain;
  if (!domain) return { status: "skipped", reason: "no_public_domain" };
  const now = deps.now ?? Date.now;
  const fetchImpl = deps.fetchImpl ?? fetch;

  try {
    const state = await deps.load();
    const last = state.lastAttemptAt ? Date.parse(state.lastAttemptAt) : NaN;
    if (
      !opts.force &&
      Number.isFinite(last) &&
      now() - last < (opts.minIntervalMs ?? DAY_MS)
    ) {
      return { status: "skipped", reason: "throttled" };
    }
    const people = await deps.people();
    if (!people.owner) return { status: "skipped", reason: "no_owner" };
    await deps.save({ lastAttemptAt: new Date(now()).toISOString() });

    const base = deps.registry.replace(/\/$/, "");
    const report = buildSiteReport({
      domain,
      environment: siteEnvironment({ ...deps, domain }),
      kitVersion: deps.kitVersion,
      repo: deps.repo,
      owner: people.owner,
      staff: people.staff,
    });

    // Already registered for this domain → heartbeat with the site key.
    if (state.licenseKey && state.domain === domain) {
      try {
        const reply = await call(fetchImpl, `${base}/sites/heartbeat`, report, {
          "X-Dream-License-Key": state.licenseKey,
        });
        await deps.save({
          lastReportedAt: new Date(now()).toISOString(),
          lastError: null,
          ...registryDetailsFromReply(reply),
        });
        return { status: "reported" };
      } catch (err) {
        // A rotated/revoked key (e.g. the domain re-registered elsewhere)
        // falls through to a fresh registration; anything else is an error.
        if (!(err instanceof RegistryCallError) || err.status !== 401)
          throw err;
      }
    }

    const challenge = await call<Challenge>(
      fetchImpl,
      `${base}/sites/challenge`,
      {
        domain,
      },
    );
    await deps.save({ nonce: challenge.nonce });
    const out = await call<{ licenseKey: string; keyPrefix: string }>(
      fetchImpl,
      `${base}/sites/register`,
      { ...report, challenge },
    );
    const at = new Date(now()).toISOString();
    await deps.save({
      nonce: null,
      licenseKey: out.licenseKey,
      licenseKeyPrefix: out.keyPrefix,
      domain,
      registeredAt: at,
      lastReportedAt: at,
      lastError: null,
      ...registryDetailsFromReply(out),
    });
    return { status: "registered", keyPrefix: out.keyPrefix };
  } catch (err) {
    const message = (err as Error).message.slice(0, 500);
    await deps.save({ nonce: null, lastError: message }).catch(() => undefined);
    return { status: "error", message };
  }
}
