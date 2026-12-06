import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import type {
  FullResult,
  Reporter,
  Suite,
  TestCase,
} from "@playwright/test/reporter";

/**
 * The run report: what a green tick hides.
 *
 * CI retries a failed test, so a run can pass with tests that failed first.
 * This reporter lists them, with the skipped tests, the slowest tests, the
 * run's duration and the lowest free memory. In GitHub Actions it writes to
 * the job summary; it also prints to the log. docs/TESTING.md says what to do
 * with each part.
 */

export interface ReportedAttempt {
  status: string;
  durationMs: number;
  /** The first line of the failure, if it failed. */
  error?: string;
}

export interface ReportedTest {
  /** `src/admin-roles.spec.ts:50`, as `pnpm test:e2e` takes it. */
  location: string;
  project: string;
  title: string;
  /** Playwright's verdict over all attempts. */
  outcome: ReturnType<TestCase["outcome"]>;
  /** One per attempt, in order. */
  attempts: ReportedAttempt[];
  /** The reason given to `test.skip()` or `test.fixme()`, if any. */
  skipReason?: string;
}

export interface RunData {
  status: FullResult["status"];
  durationMs: number;
  tests: ReportedTest[];
  /** The lowest `MemAvailable` seen during the run (Linux only). */
  lowestFreeMemoryMb?: number;
}

const SLOWEST = 10;
/** A stopped run can skip most of the suite: list this many, count the rest. */
const SKIPPED_SHOWN = 30;

/** `MemAvailable` from /proc/meminfo, in MB. Undefined off Linux. */
export function freeMemoryMb(meminfo?: string): number | undefined {
  let text = meminfo;
  if (text === undefined) {
    try {
      text = readFileSync("/proc/meminfo", "utf8");
    } catch {
      return undefined;
    }
  }
  const kb = /^MemAvailable:\s+(\d+) kB/m.exec(text)?.[1];
  return kb ? Math.round(Number(kb) / 1024) : undefined;
}

export function countOutcomes(tests: ReportedTest[]) {
  const count = (outcome: ReportedTest["outcome"]) =>
    tests.filter((t) => t.outcome === outcome).length;
  return {
    passed: count("expected"),
    failed: count("unexpected"),
    retried: count("flaky"),
    skipped: count("skipped"),
  };
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const minutes = (ms: number) => `${(ms / 60_000).toFixed(1)} min`;
/**
 * Safe inside a Markdown table cell. Backslashes are escaped first, so a
 * `\|` in the text can't turn the `|` escape back into a cell break.
 */
const cell = (text: string) =>
  text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\s+/g, " ");
const name = (t: ReportedTest) =>
  cell(`\`${t.location}\` ${t.title} (${t.project})`);

export function toMarkdown(run: RunData): string {
  const { passed, failed, retried, skipped } = countOutcomes(run.tests);
  const of = (outcome: ReportedTest["outcome"]) =>
    run.tests.filter((t) => t.outcome === outcome);
  const lines = [
    `### E2E run report: ${run.status}`,
    "",
    `**${passed} passed, ${failed} failed, ${retried} retried, ${skipped} skipped** in ${minutes(run.durationMs)}.` +
      (run.lowestFreeMemoryMb === undefined
        ? ""
        : ` Lowest free memory: ${(run.lowestFreeMemoryMb / 1024).toFixed(1)} GB.`),
  ];

  const attemptsTable = (
    heading: string,
    note: string,
    outcome: "flaky" | "unexpected",
  ) => {
    const rows = of(outcome);
    if (rows.length === 0) return;
    lines.push(
      "",
      `**${heading} (${rows.length}).** ${note}`,
      "",
      "| Test | Attempts | First failure |",
      "|---|---|---|",
      ...rows.map((t) => {
        const first = t.attempts.find((a) => a.error)?.error ?? "";
        return `| ${name(t)} | ${t.attempts.length} | ${cell(first)} |`;
      }),
    );
  };
  attemptsTable("Failed", "These failed on every attempt.", "unexpected");
  attemptsTable(
    "Retried",
    "These failed, then passed on a retry. Each one is a defect to fix (docs/TESTING.md).",
    "flaky",
  );

  if (skipped > 0) {
    const rows = of("skipped");
    lines.push(
      "",
      `**Skipped (${skipped}).** A test skips on purpose (a missing key) or because the run stopped before it.`,
      "",
      ...rows
        .slice(0, SKIPPED_SHOWN)
        .map(
          (t) => `- ${name(t)}${t.skipReason ? `: ${cell(t.skipReason)}` : ""}`,
        ),
      ...(rows.length > SKIPPED_SHOWN
        ? [`- … and ${rows.length - SKIPPED_SHOWN} more`]
        : []),
    );
  }

  const ran = run.tests
    .map((t) => ({ test: t, last: t.attempts.at(-1) }))
    .filter((r) => r.last !== undefined && r.test.outcome !== "skipped")
    .sort((a, b) => (b.last?.durationMs ?? 0) - (a.last?.durationMs ?? 0))
    .slice(0, SLOWEST);
  if (ran.length > 0) {
    lines.push(
      "",
      `**Slowest tests** (up to ${SLOWEST}, last attempt)`,
      "",
      "| Test | Time |",
      "|---|---|",
      ...ran.map(
        (r) => `| ${name(r.test)} | ${seconds(r.last?.durationMs ?? 0)} |`,
      ),
    );
  }
  return lines.join("\n");
}

const stripAnsi = (text: string) =>
  // eslint-disable-next-line no-control-regex -- ANSI color codes in Playwright's error messages
  text.replace(/\u001b\[[0-9;]*m/g, "");

function toReported(test: TestCase, cwd: string): ReportedTest {
  const skipReason = test.annotations.find(
    (a) => a.type === "skip" || a.type === "fixme",
  )?.description;
  return {
    ...(skipReason ? { skipReason } : {}),
    location: `${path.relative(cwd, test.location.file)}:${test.location.line}`,
    project: test.parent.project()?.name ?? "",
    // titlePath: root, project, file, then describe blocks and the test.
    title: test.titlePath().slice(3).join(" › "),
    outcome: test.outcome(),
    attempts: test.results.map((r) => ({
      status: r.status,
      durationMs: r.duration,
      ...(r.error?.message
        ? {
            error: stripAnsi(r.error.message).split("\n")[0]?.slice(0, 160),
          }
        : {}),
    })),
  };
}

export default class RunReport implements Reporter {
  private suite: Suite | undefined;
  private lowestFreeMemoryMb: number | undefined;
  private sampler: NodeJS.Timeout | undefined;

  onBegin(_config: unknown, suite: Suite) {
    this.suite = suite;
    const sample = () => {
      const mb = freeMemoryMb();
      if (mb === undefined) return;
      this.lowestFreeMemoryMb = Math.min(this.lowestFreeMemoryMb ?? mb, mb);
    };
    sample();
    this.sampler = setInterval(sample, 5_000);
    this.sampler.unref();
  }

  onEnd(result: FullResult) {
    clearInterval(this.sampler);
    const cwd = process.cwd();
    const markdown = toMarkdown({
      status: result.status,
      durationMs: result.duration,
      tests: (this.suite?.allTests() ?? []).map((t) => toReported(t, cwd)),
      lowestFreeMemoryMb: this.lowestFreeMemoryMb,
    });
    console.log(`\n${markdown}\n`);
    // GitHub Actions' own variable: the file a step's summary is read from.
    const summary = process.env.GITHUB_STEP_SUMMARY;
    if (summary) appendFileSync(summary, `${markdown}\n`);
  }

  printsToStdio() {
    return false;
  }
}
