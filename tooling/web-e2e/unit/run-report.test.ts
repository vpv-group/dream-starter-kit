import { describe, expect, it } from "vitest";

import type { ReportedTest, RunData } from "../run-report";
import { countOutcomes, freeMemoryMb, toMarkdown } from "../run-report";

const test = (
  title: string,
  outcome: ReportedTest["outcome"],
  attempts: ReportedTest["attempts"],
  extra: Partial<ReportedTest> = {},
): ReportedTest => ({
  location: `src/${title.replace(/\W+/g, "-")}.spec.ts:10`,
  project: "chromium",
  title,
  outcome,
  attempts,
  ...extra,
});

const passed = (title: string, durationMs: number) =>
  test(title, "expected", [{ status: "passed", durationMs }]);

const run = (tests: ReportedTest[], extra: Partial<RunData> = {}): RunData => ({
  status: "passed",
  durationMs: 402_000,
  tests,
  ...extra,
});

describe("freeMemoryMb", () => {
  it("reads MemAvailable in MB", () => {
    expect(
      freeMemoryMb(
        "MemTotal:       16000000 kB\nMemAvailable:    8601600 kB\nSwapFree: 0 kB\n",
      ),
    ).toBe(8400);
  });

  it("is undefined when the line is missing", () => {
    expect(freeMemoryMb("MemTotal: 16000000 kB\n")).toBeUndefined();
  });
});

describe("countOutcomes", () => {
  it("counts a retried test apart from a passed one", () => {
    expect(
      countOutcomes([
        passed("a", 100),
        test("b", "flaky", [
          { status: "failed", durationMs: 50, error: "Error: boom" },
          { status: "passed", durationMs: 60 },
        ]),
        test("c", "unexpected", [{ status: "failed", durationMs: 5 }]),
        test("d", "skipped", []),
      ]),
    ).toEqual({ passed: 1, failed: 1, retried: 1, skipped: 1 });
  });
});

describe("toMarkdown", () => {
  it("is short for a clean run", () => {
    const markdown = toMarkdown(
      run([passed("signs in", 1500)], { lowestFreeMemoryMb: 8602 }),
    );
    expect(markdown).toContain("### E2E run report: passed");
    expect(markdown).toContain(
      "**1 passed, 0 failed, 0 retried, 0 skipped** in 6.7 min. Lowest free memory: 8.4 GB.",
    );
    expect(markdown).not.toContain("**Retried");
    expect(markdown).not.toContain("**Failed");
    expect(markdown).not.toContain("**Skipped");
  });

  it("leaves memory out where it can't be read", () => {
    expect(toMarkdown(run([passed("a", 1)]))).not.toContain("free memory");
  });

  it("lists a retried test with its attempts and first failure", () => {
    const markdown = toMarkdown(
      run([
        test("billing | changes the plan", "flaky", [
          { status: "timedOut", durationMs: 60_000, error: "Test timeout" },
          { status: "passed", durationMs: 4_000 },
        ]),
      ]),
    );
    expect(markdown).toContain("**Retried (1).**");
    // A `|` in a title must not break the table.
    expect(markdown).toContain(
      "| `src/billing-changes-the-plan.spec.ts:10` billing \\| changes the plan (chromium) | 2 | Test timeout |",
    );
  });

  it("escapes a backslash before a `|`, so the row keeps its cells", () => {
    const markdown = toMarkdown(
      run([
        test("matches a path", "unexpected", [
          // The message holds `C:\|x`: a backslash, then a pipe.
          { status: "failed", durationMs: 1, error: "Error: got C:\\|x" },
        ]),
      ]),
    );
    // `\\` is a literal backslash and `\|` a literal pipe: no new cell.
    expect(markdown).toContain("| 1 | Error: got C:\\\\\\|x |");
  });

  it("lists failed and skipped tests, with the skip reason", () => {
    const markdown = toMarkdown(
      run(
        [
          test("pays", "unexpected", [
            { status: "failed", durationMs: 10, error: "Error: no card" },
            { status: "failed", durationMs: 10, error: "Error: no card" },
          ]),
          test("live checkout", "skipped", [], {
            skipReason: "no STRIPE_SECRET_KEY",
          }),
        ],
        { status: "failed" },
      ),
    );
    expect(markdown).toContain("### E2E run report: failed");
    expect(markdown).toContain("**Failed (1).**");
    expect(markdown).toContain("| 2 | Error: no card |");
    expect(markdown).toContain(
      "- `src/live-checkout.spec.ts:10` live checkout (chromium): no STRIPE_SECRET_KEY",
    );
  });

  it("counts the skipped tests past the first 30", () => {
    const tests = Array.from({ length: 34 }, (_, i) =>
      test(`s${i}`, "skipped", []),
    );
    const markdown = toMarkdown(run(tests, { status: "timedout" }));
    expect(markdown).toContain("**Skipped (34).**");
    expect(
      markdown.split("\n").filter((l) => l.startsWith("- `")),
    ).toHaveLength(30);
    expect(markdown).toContain("- … and 4 more");
  });

  it("ranks the 10 slowest tests by their last attempt", () => {
    const tests = Array.from({ length: 12 }, (_, i) =>
      passed(`t${i}`, (i + 1) * 1000),
    );
    const markdown = toMarkdown(run([...tests, test("s", "skipped", [])]));
    expect(markdown).toContain("**Slowest tests** (up to 10, last attempt)");
    const rows = markdown.split("\n").filter((l) => l.endsWith(" s |"));
    expect(rows).toHaveLength(10);
    expect(rows[0]).toContain("t11 (chromium) | 12.0 s |");
    expect(rows.at(-1)).toContain("t2 (chromium) | 3.0 s |");
  });
});
