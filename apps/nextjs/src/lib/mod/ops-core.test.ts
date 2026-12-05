import { describe, expect, it } from "vitest";

import type { GithubPr, OpsPr } from "./ops-core";
import {
  bulkMergeable,
  classifyOpsPr,
  dispatchBody,
  prStage,
  prTarget,
  runTarget,
  summarizeChecks,
  toOpsPrs,
} from "./ops-core";

const pr = (number: number, ref: string, labels: string[] = []): GithubPr => ({
  number,
  title: `PR ${number}`,
  html_url: `https://github.com/o/r/pull/${number}`,
  labels: labels.map((name) => ({ name })),
  head: { ref },
});

describe("classifyOpsPr", () => {
  it("recognizes kit update PRs by branch or label", () => {
    expect(classifyOpsPr(pr(1, "sync/upstream-2026-11-25"))).toBe("kit");
    expect(classifyOpsPr(pr(2, "renamed", ["kit-update"]))).toBe("kit");
    expect(classifyOpsPr(pr(3, "x", ["kit-update-conflicts"]))).toBe("kit");
    expect(classifyOpsPr(pr(10, "dream/kit-update-2026-12-01"))).toBe("kit");
  });

  it("recognizes module op PRs by branch or label", () => {
    expect(classifyOpsPr(pr(4, "mod/update-crm-123"))).toBe("module");
    expect(classifyOpsPr(pr(5, "x", ["module-op"]))).toBe("module");
    expect(classifyOpsPr(pr(11, "dream/update-crm-9"))).toBe("module");
    expect(classifyOpsPr(pr(12, "x", ["dream-update"]))).toBe("module");
  });

  it("ignores everyone else's PRs", () => {
    expect(classifyOpsPr(pr(6, "feature/login", ["bug"]))).toBeNull();
  });
});

describe("toOpsPrs", () => {
  it("lists kit PRs first and flags conflicts", () => {
    const out = toOpsPrs([
      pr(9, "mod/update-crm-1", ["module-op", "module-op-conflicts"]),
      pr(3, "feature/x"),
      pr(7, "sync/upstream-2026-11-25", ["kit-update"]),
    ]);
    expect(out.map((p) => [p.number, p.kind, p.conflicts])).toEqual([
      [7, "kit", false],
      [9, "module", true],
    ]);
    const flagged = toOpsPrs([
      pr(1, "dream/update-crm-1", ["dream-update", "dream-review"]),
      pr(2, "dream/add-ai-2", ["dream-update", "dream-approved"]),
    ]);
    expect(flagged.map((p) => [p.needsReview, p.approved])).toEqual([
      [true, false],
      [false, true],
    ]);
    expect(out[0]?.url).toBe("https://github.com/o/r/pull/7");
  });
});

describe("dispatchBody", () => {
  it("targets the default branch, falling back to main", () => {
    expect(dispatchBody({ op: "update", slug: "crm" }, "trunk").ref).toBe(
      "trunk",
    );
    expect(dispatchBody({ op: "update", slug: "crm" }, null).ref).toBe("main");
  });

  it("maps module op inputs", () => {
    expect(
      dispatchBody({ op: "remove", slug: "crm", keepData: true }, "main")
        .inputs,
    ).toEqual({
      op: "remove",
      source: "",
      slug: "crm",
      version: "",
      keep_data: "true",
      approved: "false",
      pr: "",
    });
  });

  it("sends kit-update with no module inputs", () => {
    expect(
      dispatchBody(
        { op: "kit-update", slug: "crm", source: "x", keepData: true },
        "main",
      ).inputs,
    ).toEqual({
      op: "kit-update",
      source: "",
      slug: "",
      version: "",
      keep_data: "false",
      approved: "false",
      pr: "",
    });
  });
});

describe("dispatchBody approval", () => {
  it("marks admin installs and updates approved, never removals or checks", () => {
    const approved = (op: Parameters<typeof dispatchBody>[0]["op"]) =>
      dispatchBody({ op, slug: "crm", approved: true }, "main").inputs.approved;
    expect(approved("add")).toBe("true");
    expect(approved("update")).toBe("true");
    expect(approved("remove")).toBe("false");
    expect(approved("merge")).toBe("false");
    expect(dispatchBody({ op: "check", slug: "x" }, "main").inputs.slug).toBe(
      "",
    );
  });
});

describe("prTarget", () => {
  it("reads the slug and version from the PR marker", () => {
    expect(
      prTarget(
        'Update.\n\n<!-- dream-update {"kind":"module","op":"update","slug":"crm","to":"1.3.0","verified":true} -->',
      ),
    ).toEqual({ slug: "crm", to: "1.3.0", also: [] });
    expect(prTarget(null)).toEqual({ slug: null, to: null, also: [] });
    expect(prTarget("<!-- dream-update {oops} -->")).toEqual({
      slug: null,
      to: null,
      also: [],
    });
    expect(
      prTarget(
        '<!-- dream-update {"kind":"module","op":"add","slug":"projects-adapter-github","to":"0.1.0","verified":true,"also":["projects"]} -->',
      ).also,
    ).toEqual(["projects"]);
  });

  it("passes the chosen PR to a merge dispatch", () => {
    expect(dispatchBody({ op: "merge", pr: 12 }, "main").inputs.pr).toBe("12");
  });
});

describe("runTarget", () => {
  it("reads the op and modules from a run-name", () => {
    expect(runTarget("Module ops · add dream:projects-adapter-github")).toEqual(
      { op: "add", slugs: ["projects-adapter-github"] },
    );
    expect(runTarget("Module ops · add dream:a dream:b@1.2.0")).toEqual({
      op: "add",
      slugs: ["a", "b"],
    });
    expect(runTarget("Module ops · update crm")).toEqual({
      op: "update",
      slugs: ["crm"],
    });
    expect(runTarget("Module ops · check")).toEqual({ op: "check", slugs: [] });
    expect(runTarget("Module ops")).toBeNull();
  });
});

describe("dispatchBody batches", () => {
  it("joins several add sources into one run", () => {
    expect(
      dispatchBody(
        {
          op: "add",
          sources: ["dream:a", "dream:b", "dream:a"],
          approved: true,
        },
        "main",
      ).inputs.source,
    ).toBe("dream:a dream:b");
  });
});

describe("bulkMergeable", () => {
  const update = (number: number, flags: Partial<OpsPr> = {}): OpsPr => ({
    number,
    title: `PR ${number}`,
    url: "",
    kind: "module",
    conflicts: false,
    finishing: false,
    needsAnswer: false,
    sha: null,
    needsReview: false,
    approved: false,
    slug: null,
    to: null,
    also: [],
    ...flags,
  });

  it("leaves out conflicts and updates that wait for a person", () => {
    expect(
      bulkMergeable([
        update(1),
        update(2, { conflicts: true }),
        update(3, { needsReview: true }),
        update(4, { kind: "kit" }),
      ]).map((p) => p.number),
    ).toEqual([1, 4]);
  });
});

describe("summarizeChecks", () => {
  it("counts the latest run per check, and names one running and one failed", () => {
    expect(
      summarizeChecks([
        { name: "lint", status: "completed", conclusion: "success" },
        { name: "e2e", status: "in_progress", conclusion: null },
        {
          name: "typecheck",
          status: "completed",
          conclusion: "failure",
          html_url: "u",
        },
        // An older run of lint, re-run since.
        { name: "lint", status: "completed", conclusion: "failure" },
      ]),
    ).toEqual({
      total: 3,
      done: 2,
      failed: 1,
      running: "e2e",
      failedName: "typecheck",
      failedUrl: "u",
    });
  });
});

describe("prStage", () => {
  const base = {
    conflicts: false,
    needsReview: false,
    approved: true,
    finishing: false,
    needsAnswer: false,
  };
  const checks = (done: number, total: number, failed = 0) => ({
    total,
    done,
    failed,
    running: done < total ? "e2e" : null,
    failedName: failed ? "typecheck" : null,
    failedUrl: null,
  });
  const on = { autoMerge: true, autoFinish: true };
  const off = { autoMerge: true, autoFinish: false };

  it("shows check progress while they run", () => {
    expect(prStage(base, checks(3, 7), on)).toEqual({
      stage: "checks",
      label: "Running checks 3/7",
      detail: "e2e",
    });
  });

  it("calls a failure Claude is handling an update in progress", () => {
    expect(prStage(base, checks(7, 7, 1), on).stage).toBe("finishing");
    expect(prStage({ ...base, conflicts: true }, checks(7, 7), on).label).toBe(
      "Update in progress",
    );
  });

  it("asks for attention, calmly, only when nobody is handling it", () => {
    expect(prStage(base, checks(7, 7, 1), off)).toEqual({
      stage: "attention",
      label: "Checks need a look",
      detail: "typecheck didn't pass.",
    });
    expect(prStage({ ...base, conflicts: true }, checks(7, 7), off).label).toBe(
      "An update needs a finishing step",
    );
  });

  it("a question comes first; then ready or merging when green", () => {
    expect(prStage({ ...base, needsAnswer: true }, null, on).stage).toBe(
      "question",
    );
    expect(
      prStage({ ...base, needsReview: true }, checks(7, 7), on).stage,
    ).toBe("ready");
    expect(prStage(base, checks(7, 7), on).stage).toBe("merging");
    expect(
      prStage({ ...base, approved: false }, checks(7, 7), {
        autoMerge: false,
        autoFinish: true,
      }).stage,
    ).toBe("ready");
  });
});

describe("dispatchBody finish", () => {
  it("passes the PR and the owner's answers", () => {
    expect(
      dispatchBody({ op: "finish", pr: 80, answers: '{"id":"1"}' }, "main")
        .inputs,
    ).toMatchObject({ op: "finish", pr: "80", answers: '{"id":"1"}' });
  });
});
