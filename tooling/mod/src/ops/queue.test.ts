import { describe, expect, it } from "vitest";

import type { QueueInput } from "./queue";
import { prMarker, withThen } from "./pr-meta";
import { planQueue, queueAfterMerge, runSlug } from "./queue";

const row = (
  slug: string,
  updateAvailable: boolean,
  waitsFor: string[] = [],
) => ({
  slug,
  latest: updateAvailable ? "9.9.9" : null,
  updateAvailable,
  waitsFor,
});

const input = (over: Partial<QueueInput> = {}): QueueInput => ({
  queued: [],
  rows: [
    row("crm", true),
    row("client-portal", true, ["crm"]),
    row("projects", true),
    row("projects-adapter-github", true, ["projects"]),
  ],
  paused: new Set(),
  skipped: new Set(),
  openPrs: new Map(),
  running: new Set(),
  ...over,
});

describe("planQueue", () => {
  it("Update all: one update at a time, dependencies first", () => {
    const plan = planQueue(
      input({
        queued: ["crm", "client-portal", "projects", "projects-adapter-github"],
      }),
    );
    const waiting = ["client-portal", "projects-adapter-github", "projects"];
    expect(plan.start).toEqual([{ op: "update", slug: "crm", then: waiting }]);
    expect(plan.waiting).toEqual([
      { slug: "client-portal", after: ["crm"] },
      { slug: "projects-adapter-github", after: ["projects"] },
      { slug: "projects", after: ["crm"] },
    ]);
    expect(plan.attach).toEqual([]);
  });

  it("Update all with a kit release: only the kit starts", () => {
    const plan = planQueue(
      input({ queued: ["kit", "crm", "client-portal", "projects"] }),
    );
    expect(plan.start).toEqual([
      { op: "kit-update", then: ["client-portal", "crm", "projects"] },
    ]);
    expect(plan.waiting).toEqual([
      { slug: "client-portal", after: ["crm"] },
      { slug: "crm", after: ["kit"] },
      { slug: "projects", after: ["kit"] },
    ]);
  });

  it("after the kit merges: the next module starts, the rest ride on it", () => {
    const plan = planQueue(input({ queued: ["projects", "crm"] }));
    // Same depth: queue order decides.
    expect(plan.start).toEqual([
      { op: "update", slug: "projects", then: ["crm"] },
    ]);
  });

  it("nothing new starts while a queued update is still open", () => {
    const plan = planQueue(
      input({ queued: ["crm", "projects"], openPrs: new Map([["crm", 80]]) }),
    );
    expect(plan.start).toEqual([]);
    expect(plan.attach).toEqual([{ pr: 80, slug: "crm", then: ["projects"] }]);
  });

  it("one module's Update brings the update it needs first", () => {
    const plan = planQueue(input({ queued: ["client-portal"] }));
    expect(plan.start).toEqual([
      { op: "update", slug: "crm", then: ["client-portal"] },
    ]);
  });

  it("after crm merges: the portal starts", () => {
    const plan = planQueue(
      input({
        queued: ["client-portal"],
        rows: [row("crm", false), row("client-portal", true)],
      }),
    );
    expect(plan.start).toEqual([
      { op: "update", slug: "client-portal", then: [] },
    ]);
    expect(plan.waiting).toEqual([]);
  });

  it("a chain resolves one step per merge", () => {
    const rows = [row("a", true, ["b"]), row("b", true, ["c"]), row("c", true)];
    const first = planQueue(input({ queued: ["a"], rows }));
    expect(first.start).toEqual([
      { op: "update", slug: "c", then: ["a", "b"] },
    ]);
    const second = planQueue(
      input({
        queued: ["a", "b"],
        rows: [row("a", true, ["b"]), row("b", true), row("c", false)],
      }),
    );
    expect(second.start).toEqual([{ op: "update", slug: "b", then: ["a"] }]);
  });

  it("waiting modules attach to the open PR they wait for", () => {
    const plan = planQueue(
      input({
        queued: ["client-portal"],
        openPrs: new Map([["crm", 65]]),
      }),
    );
    expect(plan.start).toEqual([]);
    expect(plan.attach).toEqual([
      { pr: 65, slug: "crm", then: ["client-portal"] },
    ]);
    expect(plan.notes).toContainEqual({ slug: "crm", why: "already updating" });
  });

  it("the kit first; a module with nothing yet waits for it", () => {
    const plan = planQueue(
      input({
        queued: ["kit", "sync"],
        rows: [row("sync", false)],
      }),
    );
    expect(plan.start).toEqual([{ op: "kit-update", then: ["sync"] }]);
    expect(plan.waiting).toEqual([{ slug: "sync", after: ["kit"] }]);
  });

  it("an open kit PR carries modules that wait for it", () => {
    const plan = planQueue(
      input({
        queued: ["sync"],
        rows: [row("sync", false)],
        openPrs: new Map([["kit", 70]]),
      }),
    );
    expect(plan.attach).toEqual([{ pr: 70, slug: "kit", then: ["sync"] }]);
  });

  it("without a kit update, a current module is just up to date", () => {
    const plan = planQueue(
      input({ queued: ["sync"], rows: [row("sync", false)] }),
    );
    expect(plan.start).toEqual([]);
    expect(plan.notes).toEqual([{ slug: "sync", why: "up to date" }]);
  });

  it("paused and skipped dependencies don't hold anything up", () => {
    for (const over of [
      { paused: new Set(["crm"]) },
      { skipped: new Set(["crm@9.9.9"]) },
    ]) {
      const plan = planQueue(input({ queued: ["client-portal"], ...over }));
      expect(plan.start).toEqual([
        { op: "update", slug: "client-portal", then: [] },
      ]);
    }
  });

  it("a paused module never starts", () => {
    const plan = planQueue(
      input({ queued: ["crm", "kit"], paused: new Set(["crm", "kit"]) }),
    );
    expect(plan.start).toEqual([]);
    expect(plan.notes.map((n) => n.slug)).toEqual(["kit", "crm"]);
  });

  it("nothing starts twice: in-flight runs count", () => {
    const plan = planQueue(
      input({ queued: ["crm", "client-portal"], running: new Set(["crm"]) }),
    );
    expect(plan.start).toEqual([]);
    expect(plan.waiting).toEqual([{ slug: "client-portal", after: ["crm"] }]);
    // No PR to ride on yet: the daily check picks it up.
    expect(plan.notes).toContainEqual({
      slug: "client-portal",
      why: "waits for crm; the daily check starts it after",
    });
  });
});

describe("runSlug", () => {
  it("reads the module a run is for from its name", () => {
    expect(runSlug("Module ops · update crm")).toBe("crm");
    expect(runSlug("Module ops · kit-update ")).toBe("kit");
    expect(runSlug("Module ops · add dream:crm@1.4.0")).toBe("crm");
    expect(runSlug("Module ops · queue kit crm")).toBeNull();
    expect(runSlug("Module ops")).toBeNull();
  });
});

describe("the queue in a PR marker", () => {
  const body = `Automated run.\n\n${prMarker({
    kind: "module",
    op: "update",
    slug: "crm",
    verified: true,
  })}`;

  it("withThen adds slugs once; a body without a marker is left alone", () => {
    const once = withThen(body, ["client-portal"]);
    expect(once).toContain(`"then":["client-portal"]`);
    expect(withThen(once, ["client-portal"])).toBe(once);
    expect(withThen(once, ["projects"])).toContain(
      `"then":["client-portal","projects"]`,
    );
    expect(withThen("no marker", ["x"])).toBeNull();
  });

  it("after a merge: the queue and the approval are handed on", () => {
    expect(
      queueAfterMerge({
        body: withThen(body, ["client-portal"]),
        labels: ["dream-update", "dream-approved"],
      }),
    ).toEqual({ queued: ["client-portal"], approved: true });
    expect(queueAfterMerge({ body, labels: [] })).toEqual({
      queued: [],
      approved: false,
    });
  });
});
