import { z } from "zod/v4";

/**
 * SERVER-ONLY environment schema.
 *
 * Used by Supabase edge functions, Next.js server code, and Node scripts.
 * NEVER import this into a client/mobile bundle — it describes secrets
 * (service role key, Stripe secret, AI gateway key, Payload secret/DB). Client-safe
 * values are validated separately, per platform, with the `*_PUBLIC_` prefix.
 *
 * @see docs/ARCHITECTURE.md and `.env.example`
 */
export const serverEnvSchema = z.object({
  // --- Supabase ---
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  /** Bypasses RLS. Server/edge only — never shipped to a client. */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  /** Direct Postgres connection for migrations/seeds (optional at runtime). */
  /** Signs caller tokens for module MCP tools (apps/nextjs caller-client). */
  SUPABASE_JWT_SECRET: z.string().min(32).optional(),
  SUPABASE_DB_URL: z.url().optional(),

  // --- App ---
  APP_URL: z.url().default("http://localhost:3000"),

  // --- AI (Vercel AI Gateway) — optional until Phase 6 is configured ---
  AI_GATEWAY_API_KEY: z.string().min(1).optional(),
  /**
   * OpenAI key for voice transcription (the chat module's /transcribe
   * route). The AI Gateway doesn't proxy /audio/transcriptions, so Whisper is
   * called directly. Optional — voice input is off until this is set.
   */
  OPENAI_API_KEY: z.string().min(1).optional(),
  /**
   * Optional overrides for core CMS image generation (apps/nextjs image-generation
   * lib). Both optional — generation defaults through `@acme/config`
   * (DEFAULT_IMAGE_MODEL / DEFAULT_IMAGE_SYSTEM_PROMPT) and the
   * `image-generation-settings` global wins over both at runtime. Model slugs
   * live ONLY in `@acme/config` (golden rule #5); IMAGE_GENERATION_MODEL is a
   * deploy-time pin, not a new source of slugs.
   */
  IMAGE_GENERATION_MODEL: z.string().min(1).optional(),
  IMAGE_GENERATION_SYSTEM_PROMPT: z.string().min(1).optional(),

  // --- Chat channel adapters (optional; each adapter is off until set) ---
  // Slack (mod-chat-adapter-slack) — Events API webhook + chat.postMessage.
  SLACK_BOT_TOKEN: z.string().min(1).optional(),
  SLACK_SIGNING_SECRET: z.string().min(1).optional(),
  // Sendblue (mod-chat-adapter-sendblue) — iMessage/SMS in + out.
  SENDBLUE_API_KEY: z.string().min(1).optional(),
  SENDBLUE_API_SECRET: z.string().min(1).optional(),
  SENDBLUE_FROM_NUMBER: z.string().min(1).optional(),
  SENDBLUE_WEBHOOK_SECRET: z.string().min(1).optional(),
  SENDBLUE_STATUS_CALLBACK_URL: z.string().url().optional(),
  // Optional GitHub token to raise rate limits for the mod-docs GitHub sync.
  GITHUB_TOKEN: z.string().min(1).optional(),

  // --- Stripe — optional until Phase 5 is configured ---
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  /**
   * DEPRECATED and unused — the Payload Stripe endpoint was removed; billing
   * has ONE webhook (STRIPE_WEBHOOK_SECRET, or the secret the app stores in
   * Vault when it registers the endpoint). Accepted for one release so
   * existing deployments keep validating.
   */
  STRIPE_WEBHOOKS_ENDPOINT_SECRET: z.string().min(1).optional(),
  STRIPE_PRICE_MONTHLY: z.string().min(1).optional(),
  STRIPE_PRICE_YEARLY: z.string().min(1).optional(),

  // --- Payload CMS (server-only; content lives in the `cms` Postgres schema) ---
  /** Postgres connection for the least-privilege `payload_cms` role (search_path=cms). */
  PAYLOAD_DATABASE_URL: z.string().min(1).optional(),
  /** Payload encryption/JWT secret. Required once Payload is enabled. */
  PAYLOAD_SECRET: z.string().min(1).optional(),
  /** Shared secret guarding the draft-preview entry route (`/next/preview`). */
  PAYLOAD_PREVIEW_SECRET: z.string().min(1).optional(),
  // Supabase Storage (S3) — Payload media bucket (`cms-media`).
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_BUCKET: z.string().min(1).default("cms-media"),

  // --- Remote MCP server (packages/mcp) — on by default ---
  /**
   * Optional override for the HMAC secret the MCP OAuth server signs
   * access-token JWTs with. Unset, the app provisions one in Supabase Vault on
   * first use (apps/nextjs lib/mcp/config.ts), so /mcp works with no setup.
   * Generate with `openssl rand -base64 32`.
   */
  MCP_JWT_SECRET: z.string().min(1).optional(),
  /** Kill switch — set to "off" to turn the MCP server off. */
  MCP_ENABLED: z.enum(["on", "off"]).optional(),
  /**
   * "on" = the app itself redirects example.com ↔ www.example.com to
   * NEXT_PUBLIC_SITE_URL, so /mcp can answer on both (docs/MCP.md).
   */
  WWW_REDIRECT: z.enum(["on", "off"]).optional(),
  /**
   * Shared secret guarding scheduled worker endpoints (the in-app notifications
   * dispatch route, Payload's jobs runner and module cron routes). Sent as a bearer
   * token by Supabase Cron (pg_cron + pg_net). Optional: when unset it is
   * derived from SUPABASE_SERVICE_ROLE_KEY (apps/nextjs/src/lib/cron-secret.ts).
   */
  CRON_SECRET: z.string().min(1).optional(),
  /**
   * Verified links to the native app, so auth email links open the app when
   * it's installed (docs/AUTH.md → Email links open the app). iOS: comma list
   * of "<TeamID>.<bundle id>". Android: the package and the SHA-256 of its
   * signing certificate(s). All optional; unset leaves the links web-only.
   */
  NATIVE_IOS_APP_IDS: z.string().min(1).optional(),
  NATIVE_ANDROID_PACKAGE: z.string().min(1).optional(),
  NATIVE_ANDROID_CERT_SHA256: z.string().min(1).optional(),
  /**
   * The app's URL scheme (EXPO_PUBLIC_AUTH_SCHEME), for the "Open the app"
   * button iPhone browsers show on an auth email link. It only opens the code
   * screen; the link's token never goes through it.
   */
  NATIVE_APP_SCHEME: z.string().min(1).optional(),

  // --- Outgoing email (app notifications) — optional ---
  /**
   * SMTP server for the app's OWN emails, sent through Payload's nodemailer
   * adapter (e.g. the "phone number changed" security notice). Supabase Auth
   * sends its auth emails itself. Use the same SMTP provider as Supabase's
   * custom SMTP. Unset → Payload logs these emails to the console instead.
   * Locally: Mailpit's SMTP port (supabase/config.toml [inbucket] smtp_port).
   */
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  /** From address/name for app emails (default: no-reply@<app host>). */
  SMTP_FROM_ADDRESS: z.email().optional(),
  SMTP_FROM_NAME: z.string().min(1).optional(),

  // --- Cloudflare Turnstile — optional ---
  /**
   * Turnstile's SECRET key. Supabase verifies the captcha with its own copy
   * (hosted: Dashboard → Auth → Bot and Abuse Protection; local:
   * supabase/config.toml reads this var). When the app has it too,
   * /admin/connections asks Cloudflare whether it's valid. See
   * docs/TURNSTILE.md.
   */
  TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Client-safe schema (logical names, no secrets). Each app maps its
 * platform-prefixed vars (`NEXT_PUBLIC_*` / `EXPO_PUBLIC_*`) onto these names
 * before validating, so the validation rules live in one place.
 */
export const clientEnvSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  APP_URL: z.url(),
  /** Origin of the Payload REST API (the web app). Mobile reads content from here. */
  CMS_URL: z.url().optional(),
  /**
   * Cloudflare Turnstile site key (public) for the auth CAPTCHA — web:
   * NEXT_PUBLIC_TURNSTILE_SITE_KEY, mobile: EXPO_PUBLIC_TURNSTILE_SITE_KEY.
   * Optional: unset/empty makes the CAPTCHA provider inert. See docs/TURNSTILE.md.
   */
  TURNSTILE_SITE_KEY: z.string().optional(),
  /**
   * Mobile only (EXPO_PUBLIC_APP_LINK_HOSTS): the site hosts whose auth email
   * links open the app. The code screen mentions the link only when set.
   */
  APP_LINK_HOSTS: z.string().optional(),
  /**
   * Mobile only (EXPO_PUBLIC_APPLE_SIGN_IN): "true" when the iOS build has the
   * Sign in with Apple capability, so the app shows Apple's own sheet.
   */
  APPLE_SIGN_IN: z.string().optional(),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

/**
 * The OIDC token Vercel sends with each function invocation. On a deployed
 * Vercel Function it is NOT in `process.env`: it arrives as the
 * `x-vercel-oidc-token` request header, which Vercel exposes through the
 * `@vercel/request-context` global. This is the same lookup
 * `@vercel/oidc#getVercelOidcTokenSync` (and so the AI SDK's gateway provider)
 * does, read here directly so `@acme/config` needs no extra dependency.
 */
function vercelRequestOidcToken(): string | undefined {
  const store = (globalThis as Record<symbol, unknown>)[
    Symbol.for("@vercel/request-context")
  ] as
    | { get?: () => { headers?: Record<string, string | undefined> } }
    | undefined;
  try {
    return store?.get?.().headers?.["x-vercel-oidc-token"];
  } catch {
    return undefined;
  }
}

/**
 * Is the Vercel AI Gateway reachable? Two valid auth paths (see
 * https://vercel.com/docs/ai-gateway/authentication-and-byok): an explicit
 * `AI_GATEWAY_API_KEY` (set locally or in any host), OR the OIDC token that
 * Vercel injects automatically on its own deployments — the AI SDK reads
 * either. Gate AI routes on this, not on the API key alone, so a Vercel deploy
 * running purely on Gateway credits (no explicit key) isn't falsely rejected.
 * The OIDC token is runtime-injected: `VERCEL_OIDC_TOKEN` in `process.env`
 * (builds, `vercel env pull`) or, in a deployed function, the per-request
 * `x-vercel-oidc-token` header — so both are checked, outside the zod schema.
 *
 * Fallback: on any Vercel deployment (`VERCEL=1`, a system env var) the
 * gateway is treated as configured even when no token is visible (code running
 * outside a request, or OIDC federation turned off). The AI call then
 * authenticates through the SDK itself, and if OIDC really is off it fails
 * with a logged gateway error instead of a false "not configured".
 */
export function isAiGatewayConfigured(
  source: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(
    source.AI_GATEWAY_API_KEY ??
    source.VERCEL_OIDC_TOKEN ??
    vercelRequestOidcToken() ??
    source.VERCEL,
  );
}

/**
 * Does the env alone configure the remote MCP server (`MCP_JWT_SECRET` set and
 * not switched off)? The web app no longer needs it: with no env secret it
 * provisions one in Supabase Vault, so its routes gate on `isMcpEnabled()`
 * (apps/nextjs lib/mcp/config.ts), which only `MCP_ENABLED=off` turns off.
 */
export function isMcpConfigured(
  source: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(source.MCP_JWT_SECRET) && source.MCP_ENABLED !== "off";
}

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
}

/**
 * Parse & validate the server environment. Throws a readable, aggregated error
 * listing every missing/malformed variable so the app fails loudly on boot
 * rather than at some random call site later.
 */
export function parseServerEnv(
  source: Record<string, string | undefined> = process.env,
): ServerEnv {
  const parsed = serverEnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(
      `Invalid server environment variables:\n${formatIssues(parsed.error)}\n` +
        `See .env.example for the full list.`,
    );
  }
  return parsed.data;
}

/** Parse & validate a client environment (logical names). Throws on error. */
export function parseClientEnv(
  source: Record<string, string | undefined>,
): ClientEnv {
  const parsed = clientEnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(
      `Invalid client environment variables:\n${formatIssues(parsed.error)}\n` +
        `See .env.example for the full list.`,
    );
  }
  return parsed.data;
}
