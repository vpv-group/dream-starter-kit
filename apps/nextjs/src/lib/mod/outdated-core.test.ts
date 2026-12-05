import { describe, expect, it } from "vitest";

import type { OpsPr } from "./ops-core";
import type { OutdatedInput } from "./outdated-core";
import {
  cleanVersion,
  outdatedCount,
  outdatedSummary,
  planOutdated,
  updateOps,
} from "./outdated-core";

const base = (over: Partial<OutdatedInput> = {}): OutdatedInput => ({
  kit: { current: "2.5.0", latest: "v2.6.0" },
  installed: [
    { slug: "crm", name: "CRM", version: "1.2.0" },
    { slug: "docs", name: "Docs", version: "1.0.0" },
    { slug: "sync", name: "Sync", version: "0.3.0" },
  ],
  lock: {
    crm: { version: "1.2.0", source: "registry" },
    docs: { version: "1.0.0", source: "local" },
    sync: { version: "0.3.0", source: { type: "github", url: "x" } },
  },
  catalog: [
    { slug: "crm", latest: "1.2.1", kitCompat: ">=2.4.0 <3" },
    { slug: "docs", latest: "1.1.0" },
    { slug: "sync", latest: "0.4.0", kitCompat: ">=2.6.0 <3" },
  ],
  entitled: new Set(["crm"]),
  settings: { paused: [], skipped: [] },
  prs: [],
  runs: [],
  ...over,
});

const pr = (over: Partial<OpsPr>): OpsPr => ({
  number: 1,
  title: "t",
  url: "https://github.com/o/r/pull/1",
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
  ...over,
});

describe("cleanVersion", () => {
  it("strips a leading v and rejects junk", () => {
    expect(cleanVersion("v2.6.0")).toBe("2.6.0");
    expect(cleanVersion("2.6.0")).toBe("2.6.0");
    expect(cleanVersion("latest")).toBeNull();
    expect(cleanVersion(null)).toBeNull();
  });
});

describe("planOutdated", () => {
  it("offers the kit and updatable modules, not bundled ones", () => {
    const state = planOutdated(base());
    expect(state.kit).toEqual({ from: "2.5.0", to: "2.6.0", pr: null });
    expect(state.modules.map((m) => [m.slug, m.to, m.needsKit])).toEqual([
      ["crm", "1.2.1", false],
      ["sync", "0.4.0", true],
    ]);
    expect(state.running).toBe(false);
  });

  it("no kit entry when up to date or the release is unknown", () => {
    expect(
      planOutdated(base({ kit: { current: "2.6.0", latest: "v2.6.0" } })).kit,
    ).toBeNull();
    expect(
      planOutdated(base({ kit: { current: "2.5.0", latest: null } })).kit,
    ).toBeNull();
  });

  it("drops a module the newest kit can't run either", () => {
    const state = planOutdated(
      base({ kit: { current: "2.5.0", latest: null } }),
    );
    expect(state.modules.map((m) => m.slug)).toEqual(["crm"]);
  });

  it("skips registry modules the license doesn't cover", () => {
    const state = planOutdated(base({ entitled: new Set() }));
    expect(state.modules.map((m) => m.slug)).toEqual(["sync"]);
  });

  it("honors pinned, paused and skipped", () => {
    const state = planOutdated(
      base({
        lock: {
          ...base().lock,
          crm: { version: "1.2.0", source: "registry", pinned: true },
        },
        settings: { paused: ["kit"], skipped: ["sync@0.4.0"] },
      }),
    );
    expect(state.kit).toBeNull();
    expect(state.modules).toEqual([]);
  });

  it("links open PRs and reports running ops", () => {
    const state = planOutdated(
      base({
        prs: [
          pr({ number: 7, kind: "kit", url: "u7" }),
          pr({ number: 8, slug: "crm", url: "u8" }),
        ],
        runs: [{ status: "in_progress" }],
      }),
    );
    expect(state.kit?.pr).toEqual({ number: 7, url: "u7" });
    expect(state.modules.find((m) => m.slug === "crm")?.pr).toEqual({
      number: 8,
      url: "u8",
    });
    expect(state.running).toBe(true);
  });
});

describe("dependency order", () => {
  const deps = (over: Partial<OutdatedInput> = {}) =>
    base({
      installed: [
        { slug: "crm", name: "CRM", version: "1.2.0" },
        {
          slug: "portal",
          name: "Client Portal",
          version: "0.1.0",
          requires: ["crm"],
        },
      ],
      lock: {
        crm: { version: "1.2.0", source: "registry" },
        portal: { version: "0.1.0", source: "registry" },
      },
      catalog: [
        { slug: "crm", latest: "1.4.0" },
        { slug: "portal", latest: "0.3.0" },
      ],
      entitled: new Set(["crm", "portal"]),
      ...over,
    });

  it("a module waits for a required module's update, listed after it", () => {
    const state = planOutdated(deps());
    expect(state.modules.map((m) => [m.slug, m.waitsFor])).toEqual([
      ["crm", []],
      ["portal", ["CRM"]],
    ]);
  });

  it("doesn't wait once the dependency is current or paused", () => {
    expect(
      planOutdated(deps({ catalog: [{ slug: "portal", latest: "0.3.0" }] }))
        .modules[0]?.waitsFor,
    ).toEqual([]);
    expect(
      planOutdated(deps({ settings: { paused: ["crm"], skipped: [] } }))
        .modules[0]?.waitsFor,
    ).toEqual([]);
  });

  it("an open PR doesn't wait (it's already running)", () => {
    const state = planOutdated(deps({ prs: [pr({ slug: "portal" })] }));
    expect(state.modules.find((m) => m.slug === "portal")?.waitsFor).toEqual(
      [],
    );
  });
});

describe("updateOps", () => {
  it("one queue run with the kit and every module without a PR", () => {
    expect(updateOps(planOutdated(base()))).toEqual([
      { op: "queue", then: ["kit", "crm", "sync"] },
    ]);
    expect(
      updateOps(
        planOutdated(base({ prs: [pr({ kind: "kit" }), pr({ slug: "crm" })] })),
      ),
    ).toEqual([{ op: "queue", then: ["sync"] }]);
    expect(
      updateOps(
        planOutdated(
          base({
            prs: [
              pr({ kind: "kit" }),
              pr({ slug: "crm" }),
              pr({ slug: "sync" }),
            ],
          }),
        ),
      ),
    ).toEqual([]);
  });
});

describe("outdatedCount and outdatedSummary", () => {
  const mod = (name: string, to: string) => ({
    slug: name.toLowerCase(),
    name,
    from: "1.0.0",
    to,
    pr: null,
    needsKit: false,
    waitsFor: [],
  });
  const kit = { from: "2.7.2", to: "2.7.3", pr: null };

  it("counts the kit once plus each module", () => {
    expect(outdatedCount({ kit: null, modules: [], running: false })).toBe(0);
    expect(
      outdatedCount({ kit, modules: [mod("CRM", "1.1.0")], running: false }),
    ).toBe(2);
  });

  it("names what would update in one line", () => {
    expect(outdatedSummary({ kit: null, modules: [], running: false })).toBe(
      "",
    );
    expect(outdatedSummary({ kit, modules: [], running: false })).toBe(
      "Kit 2.7.3",
    );
    expect(
      outdatedSummary({
        kit,
        modules: [mod("AI Chat", "1.5.0")],
        running: false,
      }),
    ).toBe("Kit 2.7.3 and AI Chat 1.5.0");
    expect(
      outdatedSummary({
        kit,
        modules: [mod("A", "1"), mod("B", "2"), mod("C", "3")],
        running: false,
      }),
    ).toBe("Kit 2.7.3, A 1 and 2 more");
  });
});
