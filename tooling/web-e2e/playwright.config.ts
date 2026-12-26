import { defineConfig, devices } from "@playwright/test";

import { APP_URL, STUB_PORT, STUB_URL } from "./src/helpers/stack";

// From .env / the environment (src/helpers/stack.ts); the defaults are the
// kit's own ports. A second checkout sets NEXT_PUBLIC_APP_URL (and
// STUB_SERVICES_PORT) so its run doesn't reuse the first one's servers.
const baseURL = APP_URL;

export default defineConfig({
  testDir: "./src",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // One retry in CI: it costs seconds, where re-running the job costs the
  // whole run again. A test that needed it is a defect to fix, and the run
  // report lists it (docs/TESTING.md → Flaky tests). In 15 production-build
  // release runs, no test needed a second retry.
  retries: process.env.CI ? 1 : 0,
  // CI: annotate the run via the `github` reporter AND emit the static HTML
  // report into `playwright-report/` (default dir) so the workflow's
  // upload-artifact step has files to publish. `open: "never"` keeps it from
  // trying to launch a browser on failure. Local: concise `list` output.
  // `list` on CI too: per-test lines in the raw log show WHERE a wedged run
  // was when killed, and how long each test took.
  // `./run-report.ts` writes the run report to the job summary and the log:
  // retried and skipped tests, the slowest tests, the duration and the lowest
  // free memory.
  reporter: process.env.CI
    ? [["list"], ["github"], ["html", { open: "never" }], ["./run-report.ts"]]
    : "list",
  // Sized for `next dev` (the local default), where parallel workers all
  // trigger first-compiles of their routes — the 30s default times tests out
  // on the email-confirmation flows (sign-up → Mailpit → verify-link redirect
  // chain). CI runs a production build, which needs far less.
  timeout: 120_000,
  // Hard ceiling on the whole run in CI. A runner-infra flake once
  // wedged browserType.launch and the job sat for 2h; this makes Playwright
  // exit (failing loudly) before the workflow's step and job timeouts, leaving
  // room for the report upload + supabase stop steps. Sized from real runs
  // against the production build: 6-8 minutes on a public repo's runner,
  // about 15 on a private repo's 2 cores, build included.
  globalTimeout: process.env.CI ? 30 * 60_000 : undefined,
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
        /admin-site-license\.spec\.ts/,
        /signup-phone\.spec\.ts/,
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
    // The Site License panel writes the registry's details onto the site's
    // row: after the specs that set and clear that row's license key (the
    // main suite's Updates and Connections, and Connect with Stripe).
    {
      name: "site-license",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /admin-site-license\.spec\.ts/,
      dependencies: ["chromium", "stripe-connect"],
    },
    // Turning the phone step on would stop every sign-up running in parallel:
    // after everything else that signs people up, before the workspace specs.
    {
      name: "phone",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /signup-phone\.spec\.ts/,
      dependencies: ["chromium", "stripe-connect", "chat-paywall"],
    },
    // Workspace (B2B) specs need the site-wide account model set to Teams,
    // which would reroute every consumer sign-up running in parallel — so a
    // setup project flips it AFTER the main suite, and its teardown restores
    // Individuals once every workspace spec has finished (pass or fail).
    {
      name: "workspaces-setup",
      testMatch: /workspaces\.setup\.ts/,
      dependencies: ["chromium", "stripe-connect", "chat-paywall", "phone"],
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
    // Module tests). Same founder setup, same web server.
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
  // E2E_SERVER=prod (what CI sets, in ci.yml) runs against a production build
  // instead — `next build && next start` — so the suite tests what ships: the
  // production bundle and boot path (runtime DB bootstrap, Payload
  // prodMigrations). Unset, as on your machine, it is `next dev`.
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
      // CI prints the server's output (Playwright shows only stderr by
      // default), so a failed `next build` is readable in the job log.
      stdout: process.env.CI ? "pipe" : "ignore",
      env: {
        // next dev / next start listen on the port of NEXT_PUBLIC_APP_URL.
        PORT: new URL(baseURL).port || "3000",
        DREAM_REGISTRY_URL: `${STUB_URL}/registry`,
        DREAM_GITHUB_API_URL: `${STUB_URL}/github`,
        // No MCP_JWT_SECRET: the MCP server is on by default with a signing
        // secret the kit provisions in Supabase Vault, which is what a fresh
        // site runs (mcp-consent.spec.ts, admin-ai-agents.spec.ts).
        // The AI chat answers with its mock models (chat.spec.ts;
        // modules/chat/src/vendor/lib/ai/providers.ts): no AI Gateway key.
        PLAYWRIGHT: "1",
        // A site with a native app, so phone browsers get the "Open the app"
        // choice on emailed links (native-auth.spec.ts). Desktop is unaffected.
        NATIVE_IOS_APP_IDS: "ABCDE12345.com.example.app",
        NATIVE_ANDROID_PACKAGE: "com.example.app",
        NATIVE_ANDROID_CERT_SHA256: Array(32).fill("AB").join(":"),
        NATIVE_APP_SCHEME: "exampleapp",
      },
    },
  ],
});
