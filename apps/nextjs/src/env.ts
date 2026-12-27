import { createEnv } from "@t3-oss/env-nextjs";
import { vercel } from "@t3-oss/env-nextjs/presets-zod";
import { z } from "zod/v4";

import { DREAM_REGISTRY_DEFAULT_URL } from "@acme/config";

import { siteKindSchema } from "./lib/dream/site-kind";
import {
  modClientEnv,
  modClientRuntimeEnv,
  modServerEnv,
} from "./mod/env.generated";

/**
 * Build-time placeholders for the public Supabase env. A one-click / v0 deploy
 * builds with no env set, so these get baked into the client bundle and the
 * deployed app can't reach Supabase until the real values are set AND the app
 * is redeployed. `isSupabaseConfigured()` (see `~/lib/supabase/config`) detects
 * this so the UI can warn instead of failing with a cryptic "Failed to fetch".
 * Keyed off the anon-key sentinel because the URL placeholder doubles as the
 * real local-dev URL, so it can't tell "unconfigured" apart from "local dev".
 */
export const SUPABASE_URL_PLACEHOLDER = "http://127.0.0.1:54321";
export const SUPABASE_ANON_KEY_PLACEHOLDER = "set-in-vercel-env";

/**
 * Vercel's Supabase Marketplace integration sets the server key as
 * SUPABASE_SECRET_KEY (Supabase's new key names), not
 * SUPABASE_SERVICE_ROLE_KEY. Treat it as the service-role key everywhere —
 * the admin client, invites, the derived CMS credentials, storage and the
 * modules that read process.env — so a one-click deploy needs no renaming.
 * An explicit SUPABASE_SERVICE_ROLE_KEY always wins.
 */
if (!process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SECRET_KEY) {
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SECRET_KEY;
}

/**
 * Web app environment. Server vars are secrets (never bundled to the client);
 * client vars MUST be `NEXT_PUBLIC_`-prefixed. The shared, platform-agnostic
 * schema lives in `@acme/config` (used by edge functions); this file is the
 * Next-specific, build-time-validated view of it.
 */
export const env = createEnv({
  extends: [vercel()],
  shared: {
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
  },
  /** Server-only — secrets. Never exposed to the browser. */
  server: {
    // Optional so the kit boots without it, but needed by the staff-invite
    // hook (payload/hooks/invite-user.ts → lib/supabase/admin.ts): inviting a
    // user from /admin fails with a clear error until it's set. Supabase edge
    // functions receive the service role from Supabase's injected env.
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    // The Marketplace integration's name for it (aliased above).
    SUPABASE_SECRET_KEY: z.string().min(1).optional(),
    // The project's JWT secret (legacy HS256 "JWT Secret" in Supabase →
    // Project Settings → JWT Keys; the Vercel<->Supabase integration injects
    // it). Lets module MCP tools act AS the calling staff member under RLS
    // (lib/supabase/caller-client.ts). Optional: without it those tools are
    // simply not offered.
    SUPABASE_JWT_SECRET: z.string().min(32).optional(),
    SUPABASE_DB_URL: z.url().optional(),
    // Postgres URLs auto-injected by the Vercel<->Supabase integration. The
    // runtime DB bootstrap (lib/db/bootstrap.ts → resolveAdminDbUrl) uses them
    // when SUPABASE_DB_URL isn't set, so a fresh hosted project self-provisions
    // on first boot with zero manual env. It prefers the IPv4 SESSION pooler it
    // derives from POSTGRES_URL (the transaction pooler, port 6543 → 5432) over
    // POSTGRES_URL_NON_POOLING: the latter is Supabase's DIRECT connection,
    // which is IPv6-only without the IPv4 add-on and so unreachable from Vercel.
    POSTGRES_URL: z.string().min(1).optional(),
    POSTGRES_URL_NON_POOLING: z.string().min(1).optional(),
    // Opt-out for the runtime DB bootstrap (e.g. when CI owns migrations).
    DB_BOOTSTRAP: z.enum(["on", "off"]).optional(),
    AI_GATEWAY_API_KEY: z.string().min(1).optional(),
    // Optional overrides for core CMS image generation. Both default through
    // @acme/config; the image-generation-settings global wins at runtime.
    // Model slugs live ONLY in @acme/config (golden rule #5).
    IMAGE_GENERATION_MODEL: z.string().min(1).optional(),
    IMAGE_GENERATION_SYSTEM_PROMPT: z.string().min(1).optional(),
    STRIPE_SECRET_KEY: z.string().min(1).optional(),
    STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
    // DEPRECATED and unused (the Payload Stripe endpoint is gone; one webhook
    // remains — STRIPE_WEBHOOK_SECRET or the Vault-stored secret). Still
    // accepted so existing deployments don't fail validation; remove it.
    STRIPE_WEBHOOKS_ENDPOINT_SECRET: z.string().min(1).optional(),
    STRIPE_PRICE_MONTHLY: z.string().min(1).optional(),
    STRIPE_PRICE_YEARLY: z.string().min(1).optional(),
    // Payload CMS (server-only). Payload reads these directly from process.env
    // (incl. the `payload` CLI), so they're optional here; declared for typing
    // and to keep .env validated. See .env.example.
    PAYLOAD_DATABASE_URL: z.string().min(1).optional(),
    PAYLOAD_SECRET: z.string().min(1).optional(),
    PAYLOAD_PREVIEW_SECRET: z.string().min(1).optional(),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).optional(),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_BUCKET: z.string().min(1).optional(),
    // Vercel-injected repo metadata: reported to meetdream.com when the site
    // registers, so connecting GitHub binds the right repository
    // (lib/platform/host.ts).
    VERCEL_GIT_REPO_OWNER: z.string().min(1).optional(),
    VERCEL_GIT_REPO_SLUG: z.string().min(1).optional(),
    // Auto-injected by Vercel. On `preview` deployments the runtime DB
    // bootstrap and Payload's boot migrations are skipped unless
    // DB_BOOTSTRAP=on (lib/db/preview-guard.ts): a preview of an unmerged
    // branch must never migrate the production database it shares env with.
    VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
    // Auto-injected by Vercel: part of the CMS cache key
    // (lib/cms/cached-reads.ts), so a new deployment never serves menus or
    // settings cached by the previous one.
    VERCEL_DEPLOYMENT_ID: z.string().min(1).optional(),
    // Injected by Vercel when "Protection Bypass for Automation" is on. The
    // boot step keeps it in Supabase Vault so Supabase Cron's calls get past
    // Deployment Protection (x-vercel-protection-bypass).
    VERCEL_AUTOMATION_BYPASS_SECRET: z.string().min(1).optional(),
    // Dream module registry (docs/MODULES.md → Paid modules). Installs and
    // updates authenticate with this site's own license key (the dream-site
    // global) and the Meet Dream AI GitHub App: no tokens in env.
    DREAM_REGISTRY_URL: z.url().default(DREAM_REGISTRY_DEFAULT_URL),
    // GitHub REST base for /admin's update calls. Only E2E changes it (a
    // stub server, tooling/web-e2e/stub-services.mjs).
    DREAM_GITHUB_API_URL: z.url().default("https://api.github.com"),
    // Free site license (docs/MODULES.md → Site license): after the first CMS
    // seed this deployment registers its domain + admin/staff emails with
    // meetdream.com for a free license key (kit updates, free modules), then
    // reports daily. Disclosed on /cms-setup. "off" opts out entirely.
    DREAM_TELEMETRY: z.enum(["on", "off"]).optional(),
    // What this deployment tells the Dream registry it is: "production",
    // "staging" or "development". Unset = derived from VERCEL_ENV
    // (lib/dream/site-core.ts → siteEnvironment). Set "staging" on a
    // long-lived staging deployment.
    DREAM_SITE_KIND: siteKindSchema.optional(),
    // "on" = both example.com and www.example.com are served, and the app sends
    // pages to NEXT_PUBLIC_SITE_URL while /mcp answers on both
    // (lib/www-redirect.ts, docs/MCP.md → With and without www).
    WWW_REDIRECT: z.enum(["on", "off"]).optional(),
    // Remote MCP server (packages/mcp), on by default. MCP_JWT_SECRET optionally
    // overrides the signing secret the app otherwise provisions in Supabase
    // Vault (lib/mcp/config.ts); MCP_ENABLED=off is the kill switch. CRON_SECRET guards the scheduled notifications
    // endpoints (Payload jobs runner, module cron routes). Optional: derived
    // from SUPABASE_SERVICE_ROLE_KEY when unset (lib/cron-secret.ts).
    MCP_JWT_SECRET: z.string().min(1).optional(),
    MCP_ENABLED: z.enum(["on", "off"]).optional(),
    CRON_SECRET: z.string().min(1).optional(),
    // Verified links to the native app (iOS Universal Links / Android App
    // Links) so auth email links open the app when installed
    // (lib/native-app-links.ts, docs/AUTH.md → Email links open the app).
    // Unset → /.well-known/apple-app-site-association and assetlinks.json 404.
    NATIVE_IOS_APP_IDS: z.string().min(1).optional(),
    NATIVE_ANDROID_PACKAGE: z.string().min(1).optional(),
    NATIVE_ANDROID_CERT_SHA256: z.string().min(1).optional(),
    NATIVE_APP_SCHEME: z.string().min(1).optional(),
    // Outgoing SMTP for the app's own emails (Payload nodemailer adapter —
    // payload.config.ts `email`), e.g. the phone-changed security notice.
    // Unset → Payload logs those emails to the console. See .env.example.
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    SMTP_FROM_ADDRESS: z.email().optional(),
    SMTP_FROM_NAME: z.string().min(1).optional(),
    // Turnstile's secret: Supabase verifies the captcha with its own copy;
    // set here too, /admin/connections checks it's valid. docs/TURNSTILE.md.
    TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
    // Server env declared by installed modules (MOD_*) — generated by
    // `pnpm mod sync` from each module's ./env shape.
    ...modServerEnv,
  },
  /** Client-safe — compiled into the browser bundle (publishable/anon only). */
  client: {
    // Build-time placeholders so a one-click / v0 deploy builds with no env set.
    // They're baked into the bundle, so the deployed app is non-functional until
    // you set the real values (e.g. the Vercel Supabase integration) AND redeploy.
    // Locally, set them in `.env` (see .env.example). The URL must stay a valid URL.
    NEXT_PUBLIC_SUPABASE_URL: z.url().default(SUPABASE_URL_PLACEHOLDER),
    // Local dev only: the Mailpit web UI of THIS checkout's Supabase stack
    // (`pnpm dev:setup` writes it from `supabase status`). Defaults to :54324.
    NEXT_PUBLIC_LOCAL_MAILPIT_URL: z.url().optional(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z
      .string()
      .min(1)
      .default(SUPABASE_ANON_KEY_PLACEHOLDER),
    // Supabase's new API-key system renamed the browser key "anon" →
    // "publishable", and the Vercel<->Supabase integration now injects it under
    // this name. Optional fallback for NEXT_PUBLIC_SUPABASE_ANON_KEY (resolved
    // by `supabaseAnonKey()` below) — supabase-js accepts either. So a fresh
    // clone-and-connect deploy gets a working browser client with no manual env.
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
    // Local/dev default origin. On Vercel this is superseded by the auto-injected
    // production URL below (see ~/lib/site-url for the resolution order), so a
    // default deploy targets the real domain without any manual env.
    NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().optional(),
    // Cloudflare Turnstile site key (public) for the CAPTCHA on anonymous/auth
    // sign-ins. Optional — when unset the widget is skipped (use only with
    // CAPTCHA disabled in Supabase). The SECRET lives in Supabase, not here.
    // See docs/TURNSTILE.md.
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
    // Origin hosting the Payload REST API. In the browser the app reads content
    // same-origin (relative /cms-api); this is mainly for completeness/SSR.
    NEXT_PUBLIC_CMS_URL: z.url().optional(),
    // Explicit public-origin override — set to your custom domain to pin every
    // auth/Stripe/OG redirect to it (e.g. https://app.example.com).
    NEXT_PUBLIC_SITE_URL: z.url().optional(),
    // Auto-injected by Vercel for Next.js (no scheme, e.g. `my-app.vercel.app`).
    // PROJECT_PRODUCTION_URL is the stable production domain; VERCEL_URL is the
    // per-deployment URL. Both optional so local/non-Vercel builds still pass.
    NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL: z.string().min(1).optional(),
    NEXT_PUBLIC_VERCEL_URL: z.string().min(1).optional(),
    // Client env declared by installed modules (NEXT_PUBLIC_MOD_*).
    ...modClientEnv,
  },
  /**
   * Destructure from process.env so vars aren't tree-shaken away.
   */
  experimental__runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_LOCAL_MAILPIT_URL: process.env.NEXT_PUBLIC_LOCAL_MAILPIT_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    NEXT_PUBLIC_CMS_URL: process.env.NEXT_PUBLIC_CMS_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL:
      process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL,
    NEXT_PUBLIC_VERCEL_URL: process.env.NEXT_PUBLIC_VERCEL_URL,
    ...modClientRuntimeEnv,
  },
  // Do NOT skip on `process.env.CI`. Vercel sets CI=1 during builds, and when
  // validation is skipped `@t3-oss/env-nextjs` returns raw `process.env`
  // *without* applying the `.default()`s above — so `NEXT_PUBLIC_APP_URL` became
  // `undefined` and `next build` crashed on `new URL(undefined)` for a one-click
  // deploy with no env set. Letting validation run is what makes the documented
  // build-time placeholders actually take effect (and still fails loudly on a
  // genuinely malformed value). We only skip for `lint`, where eslint loads
  // `next.config.js` (which imports this file) but no real env is available.
  skipValidation: process.env.npm_lifecycle_event === "lint",
});

/**
 * The browser/anon Supabase key, resolving the new API-key naming. The
 * Vercel<->Supabase integration now injects it as
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ("anon" → "publishable" in Supabase's new
 * key system); local dev and older setups use NEXT_PUBLIC_SUPABASE_ANON_KEY.
 * supabase-js accepts either. Returns the build placeholder only when neither is
 * set (a bare one-click deploy), which `isSupabaseConfigured()` detects.
 */
export function supabaseAnonKey(): string {
  if (env.NEXT_PUBLIC_SUPABASE_ANON_KEY !== SUPABASE_ANON_KEY_PLACEHOLDER) {
    return env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  }
  return (
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
