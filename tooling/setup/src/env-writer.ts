/**
 * Builds the root `.env` for each `pnpm dev:setup` profile. Pure (no I/O) so
 * the exact output is pinned by snapshot tests (env-writer.test.ts) — this
 * one module replaces the copies that used to live in the SessionStart hook
 * and in ci.yml's `integration` job.
 *
 *   - local / cloud: `.env.example` with the local Supabase keys, a generated
 *     PAYLOAD_SECRET and the throwaway test values filled in; every var still
 *     empty is commented out (empty strings fail the zod schema's min(1)).
 *   - ci: a minimal file that mirrors a FRESH hosted project — no
 *     PAYLOAD_SECRET / PAYLOAD_DATABASE_URL (derived from the service-role
 *     key by lib/cms/derived-credentials.ts) and `sslmode=require` on the DB
 *     URL (the TLS step makes the local Postgres speak TLS like hosted).
 *
 * Every Supabase, database, SMTP, Studio and Mailpit address comes from the
 * running stack (`supabase status`) or supabase/config.toml, never from the
 * default ports: a second checkout with its own `project_id` and ports must
 * get an .env that points at its own stack (see "Running a second local
 * stack" in the README).
 */

export type Profile = "local" | "cloud" | "ci";

/** Parsed `supabase status -o env` (KEY="value" lines). */
export type SupabaseStatus = Record<string, string>;

export function parseSupabaseStatus(output: string): SupabaseStatus {
  const out: SupabaseStatus = {};
  for (const line of output.split("\n")) {
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (!m?.[1]) continue;
    let value = m[2] ?? "";
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
    }
    out[m[1]] = value;
  }
  return out;
}

function need(status: SupabaseStatus, key: string): string {
  const value = status[key];
  if (!value) {
    throw new Error(
      `supabase status did not report ${key} — is the local stack running? (supabase start)`,
    );
  }
  return value;
}

/** What setup reads from supabase/config.toml. */
export interface StackConfig {
  /** Top-level `project_id`: Docker names the containers after it. */
  projectId: string;
  /** `[studio] port`. */
  studioPort?: number;
  /** `[inbucket] port` (Mailpit's web UI + API). */
  mailpitPort?: number;
  /** `[inbucket] smtp_port`; absent when Mailpit's SMTP isn't exposed. */
  smtpPort?: number;
}

/**
 * Reads the few keys setup needs from config.toml. Not a general TOML
 * parser: `key = "string"` / `key = 123` lines under `[section]` headers,
 * which is all config.toml uses for these.
 *
 * `SUPABASE_PROJECT_ID` in `env` overrides config.toml's `project_id`, the
 * way the Supabase CLI treats it, so the containers setup looks for are the
 * ones the CLI started. Callers pass `process.env`.
 */
export function parseSupabaseConfig(
  toml: string,
  env: Record<string, string | undefined> = {},
): StackConfig {
  const values = new Map<string, string>();
  let section = "";
  for (const raw of toml.split("\n")) {
    const line = raw.trim();
    const header = /^\[([^\]]+)\]/.exec(line);
    if (header?.[1]) {
      section = header[1].trim();
      continue;
    }
    const kv = /^([A-Za-z0-9_]+)\s*=\s*(?:"([^"]*)"|(\d+))/.exec(line);
    if (!kv?.[1]) continue;
    values.set(`${section}.${kv[1]}`, kv[2] ?? kv[3] ?? "");
  }
  const port = (key: string) => {
    const value = values.get(key);
    return value && /^\d+$/.test(value) ? Number(value) : undefined;
  };
  const fromEnv = env.SUPABASE_PROJECT_ID?.trim();
  const projectId =
    (fromEnv?.length ? fromEnv : undefined) ?? values.get(".project_id");
  if (!projectId) {
    throw new Error(
      "supabase/config.toml has no project_id (and SUPABASE_PROJECT_ID is unset)",
    );
  }
  return {
    projectId,
    studioPort: port("studio.port"),
    mailpitPort: port("inbucket.port"),
    smtpPort: port("inbucket.smtp_port"),
  };
}

/**
 * The Docker container the Supabase CLI runs `service` in for this project:
 * `supabase_<service>_<project_id>`, with the CLI's own clean-up of the id
 * (runs of other characters become `_`, leading `_.-` are dropped). Use it
 * instead of the first `supabase_db_*` in `docker ps`, which can belong to
 * another checkout's stack.
 */
export function supabaseContainerName(
  service: "db" | "kong",
  projectId: string,
): string {
  const id = projectId.replace(/[^a-zA-Z0-9_.-]+/g, "_").replace(/^[_.-]+/, "");
  return `supabase_${service}_${id}`;
}

/** Where the running stack listens, for .env and the done message. */
export interface StackAddresses {
  apiUrl: string;
  dbUrl: string;
  studioUrl?: string;
  mailpitUrl?: string;
  smtpHost: string;
  smtpPort?: number;
}

export function stackAddresses(
  status: SupabaseStatus,
  config: StackConfig,
): StackAddresses {
  const apiUrl = need(status, "API_URL");
  const dbUrl = need(status, "DB_URL");
  const host = new URL(apiUrl).hostname;
  const local = (port: number | undefined) =>
    port === undefined ? undefined : `http://${host}:${port}`;
  return {
    apiUrl,
    dbUrl,
    studioUrl: status.STUDIO_URL ?? local(config.studioPort),
    // Newer CLIs say MAILPIT_URL, older ones INBUCKET_URL.
    mailpitUrl:
      status.MAILPIT_URL ?? status.INBUCKET_URL ?? local(config.mailpitPort),
    smtpHost: host,
    smtpPort: config.smtpPort,
  };
}

const PG_URL = /^(postgres(?:ql)?:\/\/(?:[^@/?#]*@)?)([^/?#]*)(.*)$/;

/** `host:port` of a postgres URL (undefined when it isn't one). */
export function pgHostPort(url: string): string | undefined {
  return PG_URL.exec(url)?.[2];
}

/** `url` with the host:port of `target` (credentials, path, query kept). */
export function withPgHostPort(url: string, target: string): string {
  const hostPort = pgHostPort(target);
  const m = PG_URL.exec(url);
  if (!hostPort || !m) return url;
  return `${m[1]}${hostPort}${m[3]}`;
}

/** Values of `KEY=value` / `KEY="value"` lines (comments skipped). */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (!m?.[1]) continue;
    const rest = (m[2] ?? "").trim();
    const quoted = /^"([^"]*)"/.exec(rest);
    out[m[1]] = quoted ? (quoted[1] ?? "") : (rest.split(/\s+#/)[0] ?? "");
  }
  return out;
}

const sameHost = (h: string) => (h === "localhost" ? "127.0.0.1" : h);
const normalizeHostPort = (hostPort: string) => {
  const i = hostPort.lastIndexOf(":");
  return i < 0
    ? sameHost(hostPort)
    : `${sameHost(hostPort.slice(0, i))}${hostPort.slice(i)}`;
};

/**
 * Lines of an existing .env that point at another stack than the running
 * one (a copy from another checkout, or a stack whose ports moved). Empty
 * when it matches. Unset vars are fine.
 */
export function envStackMismatches(
  envText: string,
  stack: StackAddresses,
): string[] {
  const env = parseEnvFile(envText);
  const out: string[] = [];
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) {
    let host: string;
    try {
      host = new URL(supabaseUrl).host;
    } catch {
      host = supabaseUrl;
    }
    if (
      normalizeHostPort(host) !== normalizeHostPort(new URL(stack.apiUrl).host)
    ) {
      out.push(
        `NEXT_PUBLIC_SUPABASE_URL is ${supabaseUrl}, the running stack's API is ${stack.apiUrl}`,
      );
    }
  }
  const dbHostPort = pgHostPort(stack.dbUrl);
  for (const key of ["SUPABASE_DB_URL", "PAYLOAD_DATABASE_URL"]) {
    const value = env[key];
    const hostPort = value ? pgHostPort(value) : undefined;
    if (
      hostPort &&
      dbHostPort &&
      normalizeHostPort(hostPort) !== normalizeHostPort(dbHostPort)
    ) {
      out.push(
        `${key} connects to ${hostPort}, the running stack's database is ${dbHostPort}`,
      );
    }
  }
  if (
    stack.smtpPort !== undefined &&
    env.SMTP_HOST &&
    env.SMTP_PORT &&
    sameHost(env.SMTP_HOST) === sameHost(stack.smtpHost) &&
    env.SMTP_PORT !== String(stack.smtpPort)
  ) {
    out.push(
      `SMTP_PORT is ${env.SMTP_PORT}, the running stack's Mailpit SMTP port is ${stack.smtpPort}`,
    );
  }
  return out;
}

/** `:54323` for `http://127.0.0.1:54323` (the URL itself if it has no port). */
function portLabel(url: string | undefined): string {
  if (!url) return "(not running)";
  try {
    const { port } = new URL(url);
    return port ? `:${port}` : url;
  } catch {
    return url;
  }
}

/** The last line of a local/cloud run, with the stack's real ports. */
export function doneMessage(stack: StackAddresses): string {
  return `done — app: pnpm dev:next (:3000) · Supabase Studio ${portLabel(stack.studioUrl)} · Mailpit ${portLabel(stack.mailpitUrl)}`;
}

/** Comment out every `KEY=""` line: unset optional vars must be absent. */
export function commentOutEmpty(text: string): string {
  return text.replace(/^([A-Z][A-Z0-9_]*)=""$/gm, '# $1=""');
}

/**
 * local/cloud: fill `.env.example`. Same replacements the SessionStart hook
 * made with sed (one per matching line, first match on each line).
 */
export function buildLocalEnv(input: {
  example: string;
  status: SupabaseStatus;
  config: StackConfig;
  payloadSecret: string;
}): string {
  const anon = need(input.status, "ANON_KEY");
  const serviceRole = need(input.status, "SERVICE_ROLE_KEY");
  const stack = stackAddresses(input.status, input.config);
  const s3Id = input.status.S3_PROTOCOL_ACCESS_KEY_ID ?? "";
  const s3Secret = input.status.S3_PROTOCOL_ACCESS_KEY_SECRET ?? "";
  const rules: [RegExp, string][] = [
    [
      /^# NEXT_PUBLIC_SUPABASE_URL=.*$/gm,
      `NEXT_PUBLIC_SUPABASE_URL="${stack.apiUrl}"`,
    ],
    [
      /^EXPO_PUBLIC_SUPABASE_URL=.*$/gm,
      `EXPO_PUBLIC_SUPABASE_URL="${stack.apiUrl}"`,
    ],
    [/^SUPABASE_DB_URL=.*$/gm, `SUPABASE_DB_URL="${stack.dbUrl}"`],
    ...(stack.mailpitUrl
      ? ([
          [
            /^# NEXT_PUBLIC_LOCAL_MAILPIT_URL=.*$/gm,
            `NEXT_PUBLIC_LOCAL_MAILPIT_URL="${stack.mailpitUrl}"`,
          ],
        ] as [RegExp, string][])
      : []),
    [/^S3_ENDPOINT=.*$/gm, `S3_ENDPOINT="${stack.apiUrl}/storage/v1/s3"`],
    // Mailpit's SMTP port; with none exposed the lines are commented out
    // (the app then logs its emails) rather than pointing at another stack.
    [/^SMTP_HOST=.*$/gm, `SMTP_HOST="${stack.smtpPort ? stack.smtpHost : ""}"`],
    [/^SMTP_PORT=.*$/gm, `SMTP_PORT="${stack.smtpPort ?? ""}"`],
    [
      /^# NEXT_PUBLIC_SUPABASE_ANON_KEY=.*$/gm,
      `NEXT_PUBLIC_SUPABASE_ANON_KEY="${anon}"`,
    ],
    [
      /^EXPO_PUBLIC_SUPABASE_ANON_KEY=.*$/gm,
      `EXPO_PUBLIC_SUPABASE_ANON_KEY="${anon}"`,
    ],
    [
      /^SUPABASE_SERVICE_ROLE_KEY=.*$/gm,
      `SUPABASE_SERVICE_ROLE_KEY="${serviceRole}"`,
    ],
    // Module MCP tools act as the caller with it (optional: older CLIs
    // don't print JWT_SECRET, and the line then stays commented out).
    ...(input.status.JWT_SECRET
      ? ([
          [
            /^# SUPABASE_JWT_SECRET=.*$/gm,
            `SUPABASE_JWT_SECRET="${input.status.JWT_SECRET}"`,
          ],
        ] as [RegExp, string][])
      : []),
    [/^PAYLOAD_SECRET=.*$/gm, `PAYLOAD_SECRET="${input.payloadSecret}"`],
    [/^S3_ACCESS_KEY_ID=.*$/gm, `S3_ACCESS_KEY_ID="${s3Id}"`],
    [/^S3_SECRET_ACCESS_KEY=.*$/gm, `S3_SECRET_ACCESS_KEY="${s3Secret}"`],
    [/^CRON_SECRET=.*$/gm, 'CRON_SECRET="local-dev-cron-secret"'],
    [
      /^AI_GATEWAY_API_KEY=.*$/gm,
      'AI_GATEWAY_API_KEY="dummy-local-key-not-real"',
    ],
    [
      /^#? ?STRIPE_WEBHOOK_SECRET=.*$/gm,
      'STRIPE_WEBHOOK_SECRET="whsec_e2e_test_secret"',
    ],
  ];
  let text = input.example;
  // Replacement strings are passed as functions so `$` in a key is literal.
  for (const [pattern, line] of rules) text = text.replace(pattern, () => line);
  // Any other database URL (PAYLOAD_DATABASE_URL, …) keeps its role and
  // options but connects to this stack's Postgres.
  text = text.replace(
    /^([A-Z][A-Z0-9_]*)="(postgres(?:ql)?:\/\/[^"]*)"/gm,
    (_, key: string, url: string) =>
      `${key}="${withPgHostPort(url, stack.dbUrl)}"`,
  );
  return commentOutEmpty(text);
}

/** ci: the minimal fresh-hosted-project env (was a heredoc in ci.yml). */
/** First line of a ci-profile .env, so other profiles know to replace it. */
export const CI_ENV_MARKER =
  "# Written by `pnpm dev:setup --profile ci` (TLS + derived CMS credentials).";

/**
 * Was this .env written for CI? It asks Postgres for TLS and omits
 * PAYLOAD_SECRET, which breaks a local or cloud stack, so those profiles
 * replace it. (Older ci files have no marker; their dummy AI key gives them
 * away.)
 */
export function isCiEnv(text: string): boolean {
  return (
    text.includes(CI_ENV_MARKER) ||
    text.includes("AI_GATEWAY_API_KEY=dummy-ci-key-not-real")
  );
}

export function buildCiEnv(
  status: SupabaseStatus,
  config: StackConfig,
): string {
  const anon = need(status, "ANON_KEY");
  const serviceRole = need(status, "SERVICE_ROLE_KEY");
  const stack = stackAddresses(status, config);
  const { apiUrl, dbUrl } = stack;
  // sslmode=require exercises the hosted-TLS path (handle existing params).
  const sslDbUrl = `${dbUrl}${dbUrl.includes("?") ? "&" : "?"}sslmode=require`;
  return [
    CI_ENV_MARKER,
    `NEXT_PUBLIC_SUPABASE_URL=${apiUrl}`,
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anon}`,
    `SUPABASE_SERVICE_ROLE_KEY=${serviceRole}`,
    ...(status.JWT_SECRET ? [`SUPABASE_JWT_SECRET=${status.JWT_SECRET}`] : []),
    `SUPABASE_DB_URL=${sslDbUrl}`,
    "NEXT_PUBLIC_APP_URL=http://localhost:3000",
    '# Dummy key so the AI chat route gets past its "AI not configured" 503',
    "# guard to the auth check (enforcement.spec.ts asserts unauth → 401).",
    "# Never used to call the gateway: the e2e request is unauthenticated.",
    "AI_GATEWAY_API_KEY=dummy-ci-key-not-real",
    `EXPO_PUBLIC_SUPABASE_URL=${apiUrl}`,
    `EXPO_PUBLIC_SUPABASE_ANON_KEY=${anon}`,
    "EXPO_PUBLIC_API_URL=http://localhost:3000",
    "# PAYLOAD_SECRET / PAYLOAD_DATABASE_URL are deliberately ABSENT:",
    "# CI exercises the zero-touch path a clone-and-connect Vercel deploy",
    "# takes — both are derived from SUPABASE_SERVICE_ROLE_KEY (+ the",
    "# admin DB URL) by lib/cms/derived-credentials.ts, and the runtime",
    "# bootstrap creates the payload_cms role with the derived password.",
    "# Throwaway signing secret for the billing Stripe webhook so",
    "# subscription.spec.ts can exercise it with self-signed events",
    "# (no Stripe account involved; never used against the Stripe API).",
    "STRIPE_WEBHOOK_SECRET=whsec_e2e_test_secret",
    "NEXT_PUBLIC_CMS_URL=http://localhost:3000",
    `S3_ENDPOINT=${apiUrl}/storage/v1/s3`,
    "S3_REGION=local",
    "S3_ACCESS_KEY_ID=stub",
    `S3_SECRET_ACCESS_KEY=${anon}`,
    "S3_BUCKET=cms-media",
    ...(stack.smtpPort === undefined
      ? []
      : [
          "# The app's own emails (e.g. the phone-changed notice) go to Mailpit's",
          "# SMTP port (supabase/config.toml [inbucket] smtp_port); profile.spec.ts",
          "# reads them back like the auth emails.",
          `SMTP_HOST=${stack.smtpHost}`,
          `SMTP_PORT=${stack.smtpPort}`,
        ]),
    "",
  ].join("\n");
}
