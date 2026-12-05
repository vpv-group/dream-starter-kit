import { defineConfig, devices } from "@playwright/test";

import { forCiRunner } from "./src/helpers/ci-runner";
import { APP_URL, STUB_PORT, STUB_URL } from "./src/helpers/stack";

// From .env / the environment (src/helpers/stack.ts); the defaults are the
// kit's own ports. A second checkout sets NEXT_PUBLIC_APP_URL (and
// STUB_SERVICES_PORT) so its run doesn't reuse the first one's servers.
const baseURL = APP_URL;

const config = defineConfig({
  testDir: "./src",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // CI: annotate the run via the `github` reporter AND emit the static HTML
  // report into `playwright-report/` (default dir) so the workflow's
  // upload-artifact step has files to publish. `open: "never"` keeps it from
  // trying to launch a browser on failure. Local: concise `list` output.
  // `list` on CI too: per-test lines in the raw log show WHERE a wedged run
  // was when killed — the dot reporter left earlier wedged runs undiagnosable.
  reporter: process.env.CI
    ? [["list"], ["github"], ["html", { open: "never" }]]
    : "list",
  // Tests run against `next dev`, where parallel workers all trigger
  // first-compiles of their routes — the 30s default times tests out on the
  // email-confirmation flows (sign-up → Mailpit → verify-link redirect chain).
  timeout: 120_000,
  // Hard ceiling on the whole run in CI. A runner-infra flake once
  // wedged browserType.launch and the job sat for 2h; this makes Playwright
  // exit (failing loudly) long before the workflow's job timeout, leaving
  // headroom for the report upload + supabase stop steps. Sized from real
  // runs: the full suite takes ~25-30min on 2-core runners (next dev
  // first-compiles dominate), so 35min is headroom-not-slack.
  globalTimeout: process.env.CI ? 35 * 60_000 : undefined,
  // Local: cap the worker count — most specs start by signing up, and
  // concurrent signups (each sending a confirmation email inside GoTrue's
  // request window) compete with `next dev` compiles for CPU and can push
  // local GoTrue past its 10s gateway deadline (504s). CI keeps Playwright's
  // default (cores/2).
  workers: process.env.CI ? undefined : 2,
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    // Runs first: provisions the founder (first sign-up) + seeds the CMS, so the
    // parallel suite below sees an existing founder and seeded content. See
    // src/founder.setup.ts.
    { name: "setup", testMatch: /founder\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: [
        /founder\.setup\.ts/,
        /workspaces?[.-].*\.ts/,
        /stripe-connect\.spec\.ts/,
        /chat-paywall\.spec\.ts/,
      ],
      dependencies: ["setup"],
    },
    // The chat paywall and knowledge index change the chat's site-wide
    // settings, which would limit chat.spec running in parallel — so after
    // the main suite, and before the workspace specs.
    {
      name: "chat-paywall",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /chat-paywall\.spec\.ts/,
      dependencies: ["chromium"],
    },
    // "Connect with Stripe" against the fake meetdream.com (stub-stripe.mjs).
    // After the main suite: updates.spec shares the stub server and the site
    // license key it sets and clears.
    {
      name: "stripe-connect",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /stripe-connect\.spec\.ts/,
      dependencies: ["chromium"],
    },
    // Workspace (B2B) specs need the site-wide account model set to Teams,
    // which would reroute every consumer sign-up running in parallel — so a
    // setup project flips it AFTER the main suite, and its teardown restores
    // Individuals once every workspace spec has finished (pass or fail).
    {
      name: "workspaces-setup",
      testMatch: /workspaces\.setup\.ts/,
      dependencies: ["chromium", "stripe-connect", "chat-paywall"],
      teardown: "workspaces-teardown",
    },
    { name: "workspaces-teardown", testMatch: /workspaces\.teardown\.ts/ },
    {
      name: "workspaces",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /workspace-.*\.spec\.ts/,
      dependencies: ["workspaces-setup"],
    },
    // Module-owned specs: modules/<slug>/e2e/*.spec.ts (docs/MODULES.md →
    // Module tests). Same founder setup, same dev server.
    {
      name: "modules",
      testDir: "../../modules",
      testMatch: /\/e2e\/.*\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
  // Playwright starts the web app (reused locally if already running). The CI
  // workflow provisions Supabase + the .env before this runs.
  //
  // NB: we deliberately do NOT force NEXT_PUBLIC_TURNSTILE_SITE_KEY on here. The
  // Turnstile widget holds a live connection to challenges.cloudflare.com, which
  // keeps the page from ever reaching `networkidle` — several specs wait on that.
  // The suite runs with Supabase CAPTCHA OFF (config.toml), so anon sign-in /
  // sign-up / favorites need no token. To exercise the widget locally, set
  // NEXT_PUBLIC_TURNSTILE_SITE_KEY (Cloudflare's always-pass test key
  // 1x00000000000000000000AA) in .env — see docs/TURNSTILE.md.
  //
  // E2E_SERVER=prod (the kit's release.yml) runs against a production build
  // instead — `next build && next start` — so the production boot path
  // (runtime DB bootstrap, Payload prodMigrations) is exercised too.
  //
  // The stub server (stub-services.mjs) stands in for meetdream.com and the
  // GitHub API, which the app calls server-side (updates.spec.ts). A dev
  // server you started yourself is reused as is, so start it with the same
  // DREAM_REGISTRY_URL / DREAM_GITHUB_API_URL to run updates.spec.ts against it.
  webServer: [
    {
      command: "node stub-services.mjs",
      url: `${STUB_URL}/health`,
      env: { STUB_SERVICES_PORT: String(STUB_PORT) },
      reuseExistingServer: !process.env.CI,
      timeout: 10_000,
    },
    {
      command:
        process.env.E2E_SERVER === "prod"
          ? "pnpm --filter @acme/nextjs build && pnpm --filter @acme/nextjs start"
          : "pnpm --filter @acme/nextjs dev",
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: process.env.E2E_SERVER === "prod" ? 900_000 : 120_000,
      env: {
        // next dev / next start listen on the port of NEXT_PUBLIC_APP_URL.
        PORT: new URL(baseURL).port || "3000",
        DREAM_REGISTRY_URL: `${STUB_URL}/registry`,
        DREAM_GITHUB_API_URL: `${STUB_URL}/github`,
        // The MCP server is on in E2E, so AI Agents and its Revoke are
        // tested (admin-ai-agents.spec.ts). A throwaway test secret; the
        // "not set up" case is a unit test (lib/admin/ai-agents.test.ts).
        MCP_JWT_SECRET:
          process.env.MCP_JWT_SECRET ??
          "e2e-only-mcp-signing-secret-not-for-production",
        // The AI chat answers with its mock models (chat.spec.ts;
        // modules/chat/src/vendor/lib/ai/providers.ts): no AI Gateway key.
        PLAYWRIGHT: "1",
      },
    },
  ],
});

// CI runs the suite on several runners (E2E_SHARD, ci.yml): see
// src/helpers/ci-runner.ts. Unset, as in local runs, nothing changes.
export default forCiRunner(config, process.env.E2E_SHARD);
