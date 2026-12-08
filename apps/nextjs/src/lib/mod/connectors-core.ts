import { z } from "zod/v4";

import type {
  ConnectorResult,
  ConnectorStatus,
  GithubSyncRepo,
  GithubSyncToken,
  SlackSyncAccess,
  SlackSyncPart,
  SlackSyncScope,
} from "@acme/mod-kit/server";

import type { CallOpts, UpdatesProblem } from "./updates-core";
import { call } from "./updates-core";

/**
 * Connector protocol with meetdream.com (pure: injected fetch, unit tested in
 * connectors-core.test.ts). Meet Dream runs the platforms ("Meet Dream AI" —
 * for Stripe, a Stripe Connect platform) and keeps every provider credential;
 * a site authenticates with its site license key and Meet Dream acts on the
 * site's OWN connected account only. The kit treats every provider the same:
 *
 * - `POST /connect/<target>/start`               → `{ url }` (onboarding or
 *   consent; Meet Dream finishes it and returns to `returnTo?<target>=connected`)
 * - `POST /sites/connectors/<target>/status`     → `ConnectorStatus`
 *   (404/`not_connected` when the site never connected)
 * - `ANY  /sites/connectors/<target>/api/<path>` → the provider's API, called
 *   by Meet Dream for this site (response passed through unchanged)
 * - `POST /sites/connectors/<target>/webhook-target` `{ url }` → `{ secret }`
 *   (Meet Dream delivers the provider's events there, signed with `secret`)
 * - `POST /sites/connectors/<target>/disconnect` → stop brokering
 *
 * Stripe is the first target (docs/STRIPE.md → Connect with Stripe). GitHub
 * issue sync and Slack have endpoints of their own (below).
 */

const statusSchema = z.object({
  accountId: z.string().min(1),
  accountName: z.string().nullable().optional(),
  livemode: z.boolean().nullable().optional(),
  publishableKey: z.string().nullable().optional(),
  ready: z.boolean().optional(),
  onboardingUrl: z.string().nullable().optional(),
});

function problem(p: UpdatesProblem): ConnectorResult<never> {
  if (p.status === "no-site-key")
    return { status: "no_key", message: p.message };
  if (p.code === "not_connected" || p.code === "not_granted")
    return { status: "not_connected", message: p.message };
  return { status: "error", message: p.message };
}

const enc = encodeURIComponent;

export async function connectorStartUrl(
  opts: CallOpts,
  target: string,
  returnTo: string,
  mode?: "test" | "live",
): Promise<ConnectorResult<{ url: string }>> {
  const res = await call(opts, `/connect/${enc(target)}/start`, {
    method: "POST",
    body: mode ? { returnTo, mode } : { returnTo },
  });
  if (!("ok" in res)) return problem(res);
  const parsed = z.object({ url: z.url() }).safeParse(res.body);
  return parsed.success
    ? { status: "ok", url: parsed.data.url }
    : { status: "error", message: "Unexpected answer from Meet Dream." };
}

export async function connectorStatus(
  opts: CallOpts,
  target: string,
): Promise<ConnectorResult<{ connection: ConnectorStatus }>> {
  const res = await call(opts, `/sites/connectors/${enc(target)}/status`, {
    method: "POST",
  });
  if (!("ok" in res)) return problem(res);
  const parsed = statusSchema.safeParse(res.body);
  return parsed.success
    ? { status: "ok", connection: parsed.data }
    : { status: "error", message: "Unexpected answer from Meet Dream." };
}

/**
 * One provider API call made by Meet Dream for this site. The provider's
 * response comes back unchanged (status, headers, body), so the provider's
 * own SDK can parse it; only a network failure rejects.
 */
export async function connectorForward(
  opts: CallOpts,
  target: string,
  path: string,
  init: { method: string; headers?: Record<string, string>; body?: string },
): Promise<Response> {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(init.headers ?? {})) {
    // The provider credential is Meet Dream's: never send one from here.
    if (k.toLowerCase() === "authorization") continue;
    headers[k] = v;
  }
  headers["X-Dream-License-Key"] = opts.siteKey;
  return (opts.fetchImpl ?? fetch)(
    `${opts.registry.replace(/\/$/, "")}/sites/connectors/${enc(target)}/api${
      path.startsWith("/") ? path : `/${path}`
    }`,
    {
      method: init.method,
      headers,
      ...(init.body === undefined ? {} : { body: init.body }),
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    },
  );
}

export async function connectorWebhookTarget(
  opts: CallOpts,
  target: string,
  url: string,
): Promise<ConnectorResult<{ secret: string }>> {
  const res = await call(
    opts,
    `/sites/connectors/${enc(target)}/webhook-target`,
    { method: "POST", body: { url } },
  );
  if (!("ok" in res)) return problem(res);
  const parsed = z.object({ secret: z.string().min(1) }).safeParse(res.body);
  return parsed.success
    ? { status: "ok", secret: parsed.data.secret }
    : { status: "error", message: "Unexpected answer from Meet Dream." };
}

export async function connectorDisconnect(
  opts: CallOpts,
  target: string,
): Promise<ConnectorResult<object>> {
  const res = await call(opts, `/sites/connectors/${enc(target)}/disconnect`, {
    method: "POST",
  });
  if (!("ok" in res)) return problem(res);
  return { status: "ok" };
}

/* -------------------------------------------------------------------------- */
/* GitHub issue sync (ConnectorBroker.githubSync). The site's owner grants     */
/* repositories on meetdream.com; the site gets one-hour tokens for those      */
/* repositories only, and meetdream.com forwards their webhooks.               */
/* -------------------------------------------------------------------------- */

const UNEXPECTED = {
  status: "error",
  message: "Unexpected answer from Meet Dream.",
} as const;

export async function githubSyncStart(
  opts: CallOpts,
  returnTo: string,
  forwardPath: string,
): Promise<ConnectorResult<{ url: string }>> {
  const res = await call(opts, "/connect/github/sync/start", {
    method: "POST",
    body: { returnTo, forwardPath },
  });
  if (!("ok" in res)) return problem(res);
  const parsed = z.object({ url: z.url() }).safeParse(res.body);
  return parsed.success ? { status: "ok", url: parsed.data.url } : UNEXPECTED;
}

const syncAccessSchema = z.object({
  repos: z.array(
    z.object({
      repo: z.string().min(1),
      repoId: z.string().min(1),
      installationId: z.string().min(1),
    }),
  ),
  forwardPath: z.string().nullable().default(null),
  forwardSecret: z.string().nullable().default(null),
});

export async function githubSyncAccess(opts: CallOpts): Promise<
  ConnectorResult<{
    repos: GithubSyncRepo[];
    forwardPath: string | null;
    forwardSecret: string | null;
  }>
> {
  const res = await call(opts, "/sites/github/sync");
  if (!("ok" in res)) return problem(res);
  const parsed = syncAccessSchema.safeParse(res.body);
  return parsed.success ? { status: "ok", ...parsed.data } : UNEXPECTED;
}

const syncTokenSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string().min(1),
  repo: z.string().min(1),
  permissions: z.record(z.string(), z.string()).default({}),
});

export async function githubSyncToken(
  opts: CallOpts,
  repo: string,
): Promise<ConnectorResult<{ token: GithubSyncToken }>> {
  const res = await call(opts, "/sites/github/sync-token", {
    method: "POST",
    body: { repo },
  });
  if (!("ok" in res)) return problem(res);
  const parsed = syncTokenSchema.safeParse(res.body);
  return parsed.success ? { status: "ok", token: parsed.data } : UNEXPECTED;
}

export async function githubSyncRevoke(
  opts: CallOpts,
  repo: string,
): Promise<ConnectorResult<{ revoked: boolean }>> {
  const res = await call(opts, "/sites/github/sync", {
    method: "DELETE",
    body: { repo },
  });
  if (!("ok" in res)) return problem(res);
  const parsed = z.object({ revoked: z.boolean() }).safeParse(res.body);
  return parsed.success
    ? { status: "ok", revoked: parsed.data.revoked }
    : UNEXPECTED;
}

/* -------------------------------------------------------------------------- */
/* Slack (ConnectorBroker.slack). The site's owner grants lists (Projects) or  */
/* a workspace (AI Chat) on meetdream.com; Meet Dream holds the bot token and  */
/* makes the Slack Web API calls, and forwards Slack's events.                 */
/* -------------------------------------------------------------------------- */

export async function slackSyncStart(
  opts: CallOpts,
  returnTo: string,
  forwardPath: string,
  part: SlackSyncPart,
): Promise<ConnectorResult<{ url: string }>> {
  const res = await call(opts, "/connect/slack/sync/start", {
    method: "POST",
    body: { returnTo, forwardPath, part },
  });
  if (!("ok" in res)) return problem(res);
  const parsed = z.object({ url: z.url() }).safeParse(res.body);
  return parsed.success ? { status: "ok", url: parsed.data.url } : UNEXPECTED;
}

// Loose, so fields a newer broker adds reach connectors instead of being
// stripped; the ones the kit knows get defaults for older brokers.
const slackAccessSchema = z.looseObject({
  lists: z.array(
    z.object({
      listId: z.string().min(1),
      teamId: z.string().min(1),
      name: z.string(),
    }),
  ),
  chat: z
    .object({ teamId: z.string().min(1) })
    .nullable()
    .default(null),
  botUserId: z.string().nullable().default(null),
  forwardPath: z.string().nullable().default(null),
  forwardSecret: z.string().nullable().default(null),
  canvases: z
    .array(
      z.object({
        teamId: z.string().min(1),
        canvasId: z.string().min(1),
        name: z.string(),
      }),
    )
    .default([]),
  channels: z
    .array(
      z.object({
        teamId: z.string().min(1),
        channelId: z.string().min(1),
        name: z.string(),
        huddles: z.boolean().default(false),
        notify: z.boolean().default(false),
      }),
    )
    .default([]),
  parts: z
    .partialRecord(
      z.enum(["projects", "chat", "notes", "huddles"]),
      z.object({
        forwardPath: z.string().min(1),
        forwardSecret: z.string().min(1),
      }),
    )
    .default({}),
});

export async function slackSyncAccess(
  opts: CallOpts,
): Promise<ConnectorResult<SlackSyncAccess>> {
  const res = await call(opts, "/sites/slack/sync");
  if (!("ok" in res)) return problem(res);
  const parsed = slackAccessSchema.safeParse(res.body);
  return parsed.success ? { status: "ok", ...parsed.data } : UNEXPECTED;
}

export async function slackSyncCall(
  opts: CallOpts,
  scope: SlackSyncScope,
  method: string,
  args: Record<string, unknown>,
): Promise<ConnectorResult<{ data: unknown }>> {
  const res = await call(opts, "/sites/slack/call", {
    method: "POST",
    body: { ...scope, method, args },
  });
  if (!("ok" in res)) return problem(res);
  // `data` is Slack's own response body, passed through.
  const parsed = z.object({ data: z.unknown() }).safeParse(res.body);
  return parsed.success && parsed.data.data !== undefined
    ? { status: "ok", data: parsed.data.data }
    : UNEXPECTED;
}

export async function slackSyncRevoke(
  opts: CallOpts,
  listId: string,
): Promise<ConnectorResult<{ revoked: boolean }>> {
  const res = await call(opts, "/sites/slack/sync", {
    method: "DELETE",
    body: { listId },
  });
  if (!("ok" in res)) return problem(res);
  const parsed = z.object({ revoked: z.boolean() }).safeParse(res.body);
  return parsed.success
    ? { status: "ok", revoked: parsed.data.revoked }
    : UNEXPECTED;
}
