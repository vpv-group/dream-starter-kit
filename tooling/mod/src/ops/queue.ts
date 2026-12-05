import type { StatusRow } from "../lifecycle";
import type { GitHubClient } from "./github";
import { APPROVED_LABEL } from "./decide-merge";
import { parsePrMeta, updatePrMeta, withThen } from "./pr-meta";

/**
 * `pnpm mod ops queue` — updates in dependency order, from one click
 * (docs/MODULES.md → Updating modules in order).
 *
 * Each update runs on its own branch from the default branch, so a module
 * whose new release relies on a newer release of a module it `requires`
 * (client-portal 0.3 on crm 1.4) must start after that update has MERGED,
 * and a module whose release needs a newer kit after the kit update. So
 * "Update all" in /admin queues everything at once and this decides, each
 * time something merges, what can start now:
 *
 * - the kit update first (`kit` in the queue), and modules whose required
 *   modules are current, start right away;
 * - the rest wait. Their slugs ride along in the hidden marker (`then`) of
 *   the update PRs started now, and of open PRs they wait for;
 * - when one of those PRs merges, module-ops.yml's `after-merge` job runs
 *   this again with that PR's `then`, so the next ones start by themselves —
 *   with the same approval (`dream-approved`) the click gave.
 *
 * The daily check runs it too, with every outdated module. Paused modules
 * neither start nor hold anything up. Pure planning (`planQueue`) is unit
 * tested in queue.test.ts; `runQueue` only reads GitHub and acts.
 */

export const KIT = "kit";

export interface QueueInput {
  /** What to update: module slugs, and `kit` for the kit. */
  queued: string[];
  /** `mod status --json` on the default branch. */
  rows: Pick<StatusRow, "slug" | "latest" | "updateAvailable" | "waitsFor">[];
  /** Paused in /admin → Updates (`kit` for the kit). */
  paused: ReadonlySet<string>;
  /** Skipped versions, `<slug>@<version>`. */
  skipped: ReadonlySet<string>;
  /** Open update PRs: slug (`kit` for the kit) → PR number. */
  openPrs: ReadonlyMap<string, number>;
  /** Slugs (and `kit`) with an update run queued or running now. */
  running: ReadonlySet<string>;
}

export type QueueOp =
  | { op: "kit-update"; then: string[] }
  | { op: "update"; slug: string; then: string[] };

export interface QueuePlan {
  /** Runs to start now; each carries the waiting slugs in `then`. */
  start: QueueOp[];
  /** Open PRs that carry the waiting slugs once they merge. */
  attach: { pr: number; slug: string; then: string[] }[];
  /** Slugs waiting for another update to merge, with what they wait for. */
  waiting: { slug: string; after: string[] }[];
  /** Queued slugs that need nothing, and why (for the log). */
  notes: { slug: string; why: string }[];
}

/**
 * How many installed modules wait for `slug`, directly or not: required
 * modules update first, so they lead the line.
 */
function depth(
  rows: Map<string, Pick<StatusRow, "slug" | "waitsFor">>,
  slug: string,
): number {
  let n = 0;
  for (const row of rows.values()) {
    if (row.waitsFor.includes(slug)) n += 1 + depth(rows, row.slug);
  }
  return n;
}

export function planQueue(input: QueueInput): QueuePlan {
  const rows = new Map(input.rows.map((r) => [r.slug, r]));
  const inFlight = (slug: string) =>
    input.openPrs.has(slug) || input.running.has(slug);
  const available = (slug: string) => {
    const row = rows.get(slug);
    return (
      !!row?.updateAvailable &&
      !input.paused.has(slug) &&
      !(row.latest && input.skipped.has(`${slug}@${row.latest}`))
    );
  };
  // What a module waits for: required modules with an update of their own
  // that will happen (not paused or skipped).
  const blockers = (slug: string) =>
    (rows.get(slug)?.waitsFor ?? []).filter((dep) => available(dep));

  // The queue, plus anything it waits for (one module's Update button
  // brings the updates it needs first). Order kept, each slug once.
  const queue: string[] = [];
  const add = (slug: string) => {
    if (queue.includes(slug)) return;
    queue.push(slug);
    if (slug !== KIT) blockers(slug).forEach(add);
  };
  input.queued.forEach(add);

  const plan: QueuePlan = { start: [], attach: [], waiting: [], notes: [] };
  const startKit = queue.includes(KIT);
  if (startKit) {
    if (input.paused.has(KIT)) {
      plan.notes.push({ slug: KIT, why: "kit updates are paused" });
    } else if (!inFlight(KIT)) {
      plan.start.push({ op: "kit-update", then: [] });
    }
  }
  const kitPending = (startKit && !input.paused.has(KIT)) || inFlight(KIT);

  const startSlugs: string[] = [];
  for (const slug of queue) {
    if (slug === KIT) continue;
    if (input.paused.has(slug)) {
      plan.notes.push({ slug, why: "updates are paused" });
    } else if (!rows.has(slug)) {
      plan.notes.push({ slug, why: "not installed" });
    } else if (inFlight(slug)) {
      plan.notes.push({ slug, why: "already updating" });
    } else if (!available(slug)) {
      // Its newest release may need the kit update: try again after it.
      if (kitPending) plan.waiting.push({ slug, after: [KIT] });
      else plan.notes.push({ slug, why: "up to date" });
    } else {
      const after = blockers(slug);
      if (after.length > 0) plan.waiting.push({ slug, after });
      else startSlugs.push(slug);
    }
  }
  // One at a time. Every update regenerates the same files (lockfile,
  // module registries, migration pins), so two open at once leave the
  // second stale the moment the first merges. Only the head starts: the kit
  // update when there is one, else the first module in dependency order,
  // else nothing while a queued update is already open or running. The
  // rest wait for it and start, one per merge, from after-merge.
  const queuedInFlight = queue.filter(
    (slug) => inFlight(slug) && !input.paused.has(slug),
  );
  const ahead = kitPending ? [KIT] : queuedInFlight;
  if (ahead.length > 0) {
    for (const slug of startSlugs) plan.waiting.push({ slug, after: ahead });
  } else {
    const ordered = [...startSlugs].sort(
      (a, b) => depth(rows, b) - depth(rows, a),
    );
    const [head, ...rest] = ordered;
    if (head) plan.start.push({ op: "update", slug: head, then: [] });
    for (const slug of rest)
      plan.waiting.push({ slug, after: head ? [head] : [] });
  }

  const then = plan.waiting.map((w) => w.slug);
  if (then.length === 0) return plan;
  for (const op of plan.start) op.then = then;
  // Open PRs of what they wait for carry them too: whichever merges last
  // starts them.
  const carriers = new Set(plan.waiting.flatMap((w) => w.after));
  for (const slug of carriers) {
    const pr = input.openPrs.get(slug);
    if (pr !== undefined) plan.attach.push({ pr, slug, then });
  }
  if (plan.start.length === 0 && plan.attach.length === 0) {
    // Only runs that haven't opened their PR yet: nothing to ride on. The
    // daily check starts them once those merge.
    for (const w of plan.waiting) {
      plan.notes.push({
        slug: w.slug,
        why: `waits for ${w.after.join(", ")}; the daily check starts it after`,
      });
    }
  }
  return plan;
}

/** "Module ops · update crm" → crm; "Module ops · kit-update" → kit. */
export function runSlug(name: string): string | null {
  const match = /^Module ops · (update|kit-update|add)(?: (\S+))?/.exec(
    name.trim(),
  );
  if (!match) return null;
  if (match[1] === "kit-update") return KIT;
  const slug = match[2]?.replace(/^dream:/, "").replace(/@.*$/, "");
  return slug && /^[a-z][a-z0-9-]*$/.test(slug) ? slug : null;
}

export interface RunQueueDeps {
  gh: GitHubClient;
  rows: QueueInput["rows"];
  settings: { paused: string[]; skipped: string[] };
  queued: string[];
  /** The click's approval: started updates merge when their checks pass. */
  approved: boolean;
  /** This run (GITHUB_RUN_ID), left out of "running". */
  selfRunId?: number;
  log?: (line: string) => void;
}

export async function runQueue(deps: RunQueueDeps): Promise<QueuePlan> {
  const { gh } = deps;
  const log = deps.log ?? (() => undefined);

  const openPrs = new Map<string, number>();
  for (const pr of await gh.listOpenPulls()) {
    const meta = updatePrMeta(pr);
    if (!meta) continue;
    if (meta.kind === "kit") openPrs.set(KIT, pr.number);
    else if (meta.op !== "remove") {
      for (const slug of [meta.slug, ...(meta.also ?? [])]) {
        openPrs.set(slug, pr.number);
      }
    }
  }
  const running = new Set<string>();
  for (const run of await gh.activeModuleOpsRuns()) {
    if (run.id === deps.selfRunId) continue;
    const slug = runSlug(run.name);
    if (slug) running.add(slug);
  }

  const plan = planQueue({
    queued: deps.queued,
    rows: deps.rows,
    paused: new Set(deps.settings.paused),
    skipped: new Set(deps.settings.skipped),
    openPrs,
    running,
  });

  const ref = await gh.defaultBranch();
  const approved = deps.approved ? "true" : "false";
  for (const op of plan.start) {
    const then = op.then.join(" ");
    if (op.op === "kit-update") {
      await gh.dispatchModuleOps(ref, { op: "kit-update", approved, then });
      log(`Started the kit update${then ? ` (then: ${then})` : ""}.`);
    } else {
      await gh.dispatchModuleOps(ref, {
        op: "update",
        slug: op.slug,
        approved,
        then,
      });
      log(`Started the ${op.slug} update${then ? ` (then: ${then})` : ""}.`);
    }
  }
  for (const a of plan.attach) {
    const pr = await gh.getPull(a.pr);
    const body = withThen(pr.body, a.then);
    if (body === null) {
      log(
        `#${a.pr} has no update marker; can't queue ${a.then.join(", ")} on it.`,
      );
    } else if (body !== pr.body) {
      await gh.updatePullBody(a.pr, body);
      log(`Queued ${a.then.join(", ")} after #${a.pr} (${a.slug}).`);
    }
  }
  for (const w of plan.waiting) {
    log(`${w.slug} waits for the ${w.after.join(", ")} update.`);
  }
  for (const n of plan.notes) log(`${n.slug}: ${n.why}.`);
  return plan;
}

/**
 * The queue a merged update PR hands on: its marker's `then`, and whether
 * it was approved in /admin (the next updates keep that approval). Only
 * PRs with a marker count (never a legacy branch name).
 */
export function queueAfterMerge(pr: {
  body: string | null;
  labels: string[];
}): { queued: string[]; approved: boolean } {
  const meta = parsePrMeta(pr.body);
  return {
    queued: meta?.then ?? [],
    approved: pr.labels.includes(APPROVED_LABEL),
  };
}
