/**
 * Server-boot instrumentation (https://nextjs.org/docs/app/guides/instrumentation).
 *
 * Two jobs:
 *
 * 1. Runtime DB bootstrap (`lib/db/bootstrap.ts`): provisions a fresh hosted
 *    Supabase database — applies `supabase/migrations/*.sql` and creates the
 *    `cms` schema + `payload_cms` role — so a one-click deploy needs no manual
 *    `supabase db push` / SQL-editor step. Idempotent: a provisioned DB
 *    short-circuits, and it never throws (it logs and degrades to the manual
 *    flow instead). We hand it the CMS warm-up (job 2) as `migrateCms` so
 *    Payload's first-boot `prodMigrations` run INSIDE the bootstrap's
 *    cross-instance advisory lock — serialized across cold-starting instances
 *    and never at request time (a failed migration's `process.exit(1)` would
 *    otherwise crash whatever request triggered it into a 500).
 *
 * 2. Warms the Payload Local API once at startup so the first request never pays
 * Payload's multi-second init (DB connect + schema load) inside the render.
 * That slow path is more than a perf nit: when `generateMetadata` (which awaits
 * the CMS branding global) is still pending at the moment Next flushes the
 * shell, Next streams the metadata after the initial UI, and the emitted HTML
 * and RSC payload can disagree about where `<meta charset>` lives. React 19
 * then fails hydration at the first element of the public layout ("Hydration
 * failed … server rendered <meta charset> …") and regenerates the whole tree
 * on the client — reproducible in dev on the first page load after boot.
 * Warming the client keeps the theme/branding reads at millisecond latency, so
 * metadata always resolves with the shell and renders into `<head>`.
 */
export async function register() {
  // Payload (and its pg driver) only runs in the Node.js runtime — skip the
  // edge pass Next also runs this hook in. NEXT_RUNTIME is set by Next itself
  // (not deployment config), so it lives outside the zod env schema and turbo's
  // globalEnv; this is the guard Next's instrumentation docs prescribe.
  // eslint-disable-next-line no-restricted-properties, turbo/no-undeclared-env-vars
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // `next build` runs this hook in its prerender workers too, but both jobs are
  // runtime concerns: provisioning mutates the database (and preview/CI builds
  // may have no DB access at all), and on a fresh project the warm-up would
  // just log Payload's "cannot connect to Postgres" into the build output —
  // the payload_cms role it connects with is created at first server BOOT, one
  // step below. NEXT_PHASE is set by Next itself, so it lives outside the zod
  // env schema (same as NEXT_RUNTIME above).
  // eslint-disable-next-line no-restricted-properties, turbo/no-undeclared-env-vars
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  // The full bootstrap (lib/db/bootstrap-runner.ts) runs the CMS migration
  // UNDER its cross-instance advisory lock (via `migrateCms`), so the
  // first-boot `prodMigrations` is serialized across cold-starting instances
  // and never races at request time — where a failed migration's
  // `process.exit(1)` surfaces as a Vercel FUNCTION_INVOCATION_FAILED 500
  // (e.g. the `/welcome` redirect on a fresh deploy). Handles its own errors —
  // never throws.
  const { runFullBootstrap, warmCms } =
    await import("~/lib/db/bootstrap-runner");
  const result = await runFullBootstrap();

  // Fast path: a fully-provisioned, fully-migrated DB skips the lock and the
  // warm-up. Warm Payload now (unlocked is safe — no migration is pending, so
  // concurrent runs just read the ledger) so the first request doesn't pay
  // Payload's multi-second init.
  //
  // But NEVER warm after a FAILED bootstrap: the payload_cms role may not
  // exist yet, and connecting as a role Supavisor can't resolve feeds its
  // credential circuit breaker until the whole tenant blocks new connections —
  // including the session connection the next bootstrap retry needs (the
  // production first-deploy spiral; see lib/cms/payload-client.ts). The
  // request-path guard re-provisions and warms on demand instead.
  const failed = result.skipped === "error" || result.error !== undefined;
  if (!result.cmsWarmed && !failed) {
    try {
      await warmCms();
    } catch (err) {
      // CMS unreachable (e.g. local Postgres not running) — fine: the public
      // pages' fetchers (lib/payload.ts) degrade to built-in defaults on their
      // own. Logged, so a failing module reconcile isn't silent.
      console.warn(
        "[instrumentation] CMS warm-up / module reconcile failed:",
        err instanceof Error ? err.message : err,
      );
    }
  }
}
