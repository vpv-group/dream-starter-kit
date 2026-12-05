/**
 * Pure helpers for the /api/modules/ops route (no env, no I/O) so the PR
 * classification and dispatch rules are unit-tested (ops-core.test.ts).
 *
 * module-ops.yml opens two kinds of update PRs, all labeled `dream-update`:
 *   - modules: branch `dream/<op>-<slug>-<run>`;
 *   - kit updates: branch `dream/kit-update-<date>`.
 * `dream-update-conflicts` marks committed conflict markers, `dream-review`
 * one that needs a person, `dream-approved` one an admin approved. PRs from
 * before (branches `mod/*` and `sync/upstream-*`, labels `module-op*` and
 * `kit-update*`) are still recognized for one release.
 */

export type OpsPrKind = "module" | "kit";

export interface GithubPr {
  number: number;
  title: string;
  html_url: string;
  body?: string | null;
  labels: { name: string }[];
  head: { ref: string; sha?: string };
  /** Closed PRs only: when it merged (null = closed without merging). */
  merged_at?: string | null;
}

export interface OpsPr {
  number: number;
  title: string;
  url: string;
  kind: OpsPrKind;
  /** The PR carries committed conflict markers and needs a human. */
  conflicts: boolean;
  /** The merge step decided a person must look at it (a comment says why). */
  needsReview: boolean;
  /** An admin approved it in /admin: it merges once checks pass. */
  approved: boolean;
  /** Claude is finishing it now (module-ops.yml → finish). */
  finishing: boolean;
  /** Claude asked the owner something and waits for the answer. */
  needsAnswer: boolean;
  /** The head commit, for its check runs. */
  sha: string | null;
  /** From the PR's hidden marker: `kit` or the module slug, and versions. */
  slug: string | null;
  to: string | null;
  /** Other modules the PR installs with `slug` (its dependencies, a batch). */
  also: string[];
}

const MARKER = /<!--\s*dream-update\s+(\{[\s\S]*?\})\s*-->/;

/** The slug, target version and extra modules module-ops.yml wrote into the PR body. */
export function prTarget(body: string | null | undefined): {
  slug: string | null;
  to: string | null;
  also: string[];
} {
  const match = body ? MARKER.exec(body) : null;
  try {
    const meta = match?.[1]
      ? (JSON.parse(match[1]) as {
          slug?: unknown;
          to?: unknown;
          also?: unknown;
        })
      : {};
    return {
      slug: typeof meta.slug === "string" ? meta.slug : null,
      to: typeof meta.to === "string" ? meta.to : null,
      also: Array.isArray(meta.also)
        ? meta.also.filter((s): s is string => typeof s === "string")
        : [],
    };
  } catch {
    return { slug: null, to: null, also: [] };
  }
}

/**
 * What a module-ops run is doing, from its run-name
 * (`Module ops · add dream:a dream:b`, module-ops.yml). Null for runs that
 * don't name their op (older workflows, schedules).
 */
export function runTarget(
  title: string | null | undefined,
): { op: string; slugs: string[] } | null {
  const match = title
    ? /^Module ops · ([a-z-]+)(?: (.+))?$/.exec(title.trim())
    : null;
  if (!match?.[1]) return null;
  const slugs = (match[2] ?? "")
    .split(/\s+/)
    .map((s) => s.replace(/^dream:/, "").replace(/@.*$/, ""))
    .filter((s) => /^[a-z][a-z0-9-]*$/.test(s));
  return { op: match[1], slugs };
}

/** Which kind of update PR this is, or null when it isn't one of ours. */
export function classifyOpsPr(
  pr: Pick<GithubPr, "labels" | "head">,
): OpsPrKind | null {
  const labels = pr.labels.map((l) => l.name);
  const ref = pr.head.ref;
  if (
    ref.startsWith("dream/kit-update-") ||
    ref.startsWith("sync/upstream-") ||
    labels.some((l) => l.startsWith("kit-update"))
  ) {
    return "kit";
  }
  if (
    ref.startsWith("dream/") ||
    ref.startsWith("mod/") ||
    labels.some((l) => l.startsWith("dream-update") || l.startsWith("module"))
  ) {
    return "module";
  }
  return null;
}

/** Open PRs → the update PRs /admin shows (kit first, then modules). */
export function toOpsPrs(prs: GithubPr[]): OpsPr[] {
  const out: OpsPr[] = [];
  for (const pr of prs) {
    const kind = classifyOpsPr(pr);
    if (!kind) continue;
    out.push({
      number: pr.number,
      title: pr.title,
      url: pr.html_url,
      kind,
      conflicts: pr.labels.some((l) => l.name.endsWith("-conflicts")),
      needsReview: pr.labels.some((l) => l.name === "dream-review"),
      approved: pr.labels.some((l) => l.name === "dream-approved"),
      finishing: pr.labels.some((l) => l.name === "dream-finishing"),
      needsAnswer: pr.labels.some((l) => l.name === "dream-needs-answer"),
      sha: pr.head.sha ?? null,
      ...prTarget(pr.body),
    });
  }
  return out.sort((a, b) =>
    a.kind === b.kind ? a.number - b.number : a.kind === "kit" ? -1 : 1,
  );
}

export type OpName =
  | "add"
  | "update"
  | "remove"
  | "kit-update"
  | "check"
  | "merge"
  | "queue"
  | "finish";

export interface OpInput {
  op: OpName;
  /** add: `dream:<slug>[@x.y.z]`; update: optional new origin. */
  source?: string;
  /** add: several catalog sources installed together (one run, one PR). */
  sources?: string[];
  slug?: string;
  version?: string;
  keepData?: boolean;
  /** An admin clicked Install or Update: the PR merges once checks pass. */
  approved?: boolean;
  /** merge: the PR an admin chose with "Merge now". finish: the PR. */
  pr?: number;
  /** finish: the owner's answers to Claude's questions (JSON). */
  answers?: string;
  /**
   * queue: what to update, in any order (`kit` for the kit); module-ops.yml
   * starts them dependencies first (tooling/mod/src/ops/queue.ts).
   */
  then?: string[];
}

const MODULE_OPS = new Set<OpName>(["add", "update", "remove"]);

/**
 * The workflow_dispatch body for module-ops.yml. Dispatches target the
 * repository's default branch (not a hard-coded `main`), which is where the
 * workflow file and the scheduled runs live.
 */
export function dispatchBody(input: OpInput, defaultBranch: string | null) {
  const mod = MODULE_OPS.has(input.op);
  return {
    ref: defaultBranch ?? "main",
    inputs: {
      op: input.op,
      source: mod
        ? input.op === "add" && input.sources?.length
          ? [...new Set(input.sources)].join(" ")
          : (input.source ?? "")
        : "",
      slug: mod ? (input.slug ?? "") : "",
      version: mod ? (input.version ?? "") : "",
      keep_data: mod && input.keepData ? "true" : "false",
      approved:
        input.approved &&
        (input.op === "add" || input.op === "update" || input.op === "queue")
          ? "true"
          : "false",
      pr:
        (input.op === "merge" || input.op === "finish") && input.pr
          ? String(input.pr)
          : "",
      ...(input.op === "finish" && input.answers
        ? { answers: input.answers }
        : {}),
      ...(input.op === "queue"
        ? { then: [...new Set(input.then ?? [])].join(" ") }
        : {}),
    },
  };
}

/**
 * Updates → **Update All**: the pull requests it may merge. No conflicts,
 * and nothing that always waits for a person (removals, major versions,
 * data-removing or workflow changes).
 */
export const bulkMergeable = (prs: OpsPr[]): OpsPr[] =>
  prs.filter((pr) => !pr.conflicts && !pr.needsReview);

/** A PR head's check runs, summed up for /admin. */
export interface CheckProgress {
  total: number;
  done: number;
  failed: number;
  /** One check still running, by name, for "Running checks 3/7 · e2e". */
  running: string | null;
  /** The first failed check, by name, with its page. */
  failedName: string | null;
  failedUrl: string | null;
}

interface RawCheckRun {
  name: string;
  status: string;
  conclusion: string | null;
  html_url?: string | null;
}

const FAILED = new Set(["failure", "timed_out", "action_required"]);

export function summarizeChecks(runs: RawCheckRun[]): CheckProgress {
  // A re-run leaves the old run in the list: the latest per name counts
  // (GitHub lists newest first).
  const latest = new Map<string, RawCheckRun>();
  for (const run of runs) if (!latest.has(run.name)) latest.set(run.name, run);
  const all = [...latest.values()];
  const failed = all.filter((r) => r.conclusion && FAILED.has(r.conclusion));
  return {
    total: all.length,
    done: all.filter((r) => r.status === "completed").length,
    failed: failed.length,
    running: all.find((r) => r.status !== "completed")?.name ?? null,
    failedName: failed[0]?.name ?? null,
    failedUrl: failed[0]?.html_url ?? null,
  };
}

/**
 * Where an update stands, in the words /admin shows. Never alarming: a
 * failure Claude is handling is "in progress"; only what needs the owner is
 * "needs attention", and then with something to click.
 */
export type UpdateStage =
  | "preparing"
  | "checks"
  | "finishing"
  | "question"
  | "attention"
  | "ready"
  | "merging";

export interface StageInfo {
  stage: UpdateStage;
  /** Short status line: "Running checks 3/7". */
  label: string;
  /** Small text under it, if any. */
  detail: string | null;
}

export function prStage(
  pr: Pick<
    OpsPr,
    "conflicts" | "needsReview" | "approved" | "finishing" | "needsAnswer"
  >,
  checks: CheckProgress | null,
  opts: { autoMerge: boolean; autoFinish: boolean },
): StageInfo {
  if (pr.needsAnswer) {
    return {
      stage: "question",
      label: "Claude has a question about this update",
      detail: "Answer it and Claude carries on.",
    };
  }
  if (pr.finishing) {
    return {
      stage: "finishing",
      label: "Update in progress",
      detail: "Claude is finishing it.",
    };
  }
  const pending = checks ? checks.done < checks.total : true;
  if (checks && pending) {
    return {
      stage: "checks",
      label:
        checks.total > 0
          ? `Running checks ${checks.done}/${checks.total}`
          : "Starting checks",
      detail: checks.running,
    };
  }
  const failed = (checks?.failed ?? 0) > 0;
  if (pr.conflicts || failed) {
    if (opts.autoFinish) {
      return {
        stage: "finishing",
        label: "Update in progress",
        detail: failed
          ? "Claude is fixing a check."
          : "Claude is bringing in the last changes.",
      };
    }
    return {
      stage: "attention",
      label: failed ? "Checks need a look" : "An update needs a finishing step",
      detail: failed
        ? `${checks?.failedName ?? "A check"} didn't pass.`
        : "Some of your own changes overlap with this update.",
    };
  }
  if (!checks) {
    return { stage: "checks", label: "Starting checks", detail: null };
  }
  if (pr.needsReview || !(pr.approved || opts.autoMerge)) {
    return {
      stage: "ready",
      label: "Ready to merge — checks passed",
      detail: pr.needsReview
        ? "Needs your OK before it goes live."
        : "Merge updates automatically is off.",
    };
  }
  return {
    stage: "merging",
    label: "Merging",
    detail: "Checks passed. It merges itself in a moment.",
  };
}
