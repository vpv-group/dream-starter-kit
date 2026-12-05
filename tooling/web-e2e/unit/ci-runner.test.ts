import type { PlaywrightTestConfig } from "@playwright/test";
import { describe, expect, it } from "vitest";

import config from "../playwright.config";
import { afterMainSuite, forCiRunner } from "../src/helpers/ci-runner";

type Project = NonNullable<PlaywrightTestConfig["projects"]>[number];

/** The kit's project graph, reduced to what forCiRunner reads. */
const PROJECTS: Project[] = [
  { name: "setup" },
  { name: "chromium", dependencies: ["setup"] },
  { name: "chat-paywall", dependencies: ["chromium"] },
  { name: "stripe-connect", dependencies: ["chromium"] },
  {
    name: "workspaces-setup",
    dependencies: ["chromium", "stripe-connect", "chat-paywall"],
    teardown: "workspaces-teardown",
  },
  { name: "workspaces-teardown" },
  { name: "workspaces", dependencies: ["workspaces-setup"] },
  { name: "modules", dependencies: ["setup"] },
];
const FIXTURE: PlaywrightTestConfig = { projects: PROJECTS };

const names = (c: PlaywrightTestConfig) =>
  (c.projects ?? []).map((project) => project.name);
const depsOf = (c: PlaywrightTestConfig, name: string) =>
  c.projects?.find((project) => project.name === name)?.dependencies;

describe("afterMainSuite", () => {
  it("finds the projects that depend on the main suite, and their teardowns", () => {
    expect([...afterMainSuite(PROJECTS)].sort()).toEqual([
      "chat-paywall",
      "stripe-connect",
      "workspaces",
      "workspaces-setup",
      "workspaces-teardown",
    ]);
  });
});

describe("forCiRunner", () => {
  it("leaves the config alone without E2E_SHARD", () => {
    expect(forCiRunner(FIXTURE, undefined)).toBe(FIXTURE);
    expect(forCiRunner(FIXTURE, "")).toBe(FIXTURE);
  });

  it("N/M: shards the main suite, without the projects that wait for it", () => {
    const shard = forCiRunner(FIXTURE, "2/3");
    expect(shard.shard).toEqual({ current: 2, total: 3 });
    expect(names(shard)).toEqual(["setup", "chromium", "modules"]);
    // Nothing depends on the main suite any more, so Playwright splits it.
    for (const project of shard.projects ?? []) {
      expect(project.dependencies ?? []).not.toContain("chromium");
    }
  });

  it("serial: only the projects that change site-wide settings, after the founder setup", () => {
    const serial = forCiRunner(FIXTURE, "serial");
    expect(serial.shard).toBeUndefined();
    // Their pages compile on first visit here, inside the tests.
    expect(serial.timeout).toBe(60_000);
    expect(
      forCiRunner({ ...FIXTURE, timeout: 120_000 }, "serial").timeout,
    ).toBe(240_000);
    expect(forCiRunner(FIXTURE, "2/3").timeout).toBeUndefined();
    expect(names(serial)).toEqual([
      "setup",
      "chat-paywall",
      "stripe-connect",
      "workspaces-setup",
      "workspaces-teardown",
      "workspaces",
    ]);
    expect(depsOf(serial, "chat-paywall")).toEqual(["setup"]);
    expect(depsOf(serial, "stripe-connect")).toEqual(["setup"]);
    expect(depsOf(serial, "workspaces-setup")).toEqual([
      "setup",
      "stripe-connect",
      "chat-paywall",
    ]);
    expect(depsOf(serial, "workspaces")).toEqual(["workspaces-setup"]);
    expect(
      serial.projects?.find((p) => p.name === "workspaces-setup")?.teardown,
    ).toBe("workspaces-teardown");
  });

  it("rejects anything else", () => {
    expect(() => forCiRunner(FIXTURE, "2")).toThrow(/E2E_SHARD/);
    expect(() => forCiRunner(FIXTURE, "all")).toThrow(/E2E_SHARD/);
  });
});

describe("the suite's own config", () => {
  // Every runner's projects must only depend on projects in that run, and
  // together the runners must cover every project.
  const runs = ["1/3", "serial"].map((shard) => forCiRunner(config, shard));

  it("keeps each run's dependencies inside the run", () => {
    for (const run of runs) {
      const inRun = new Set(names(run));
      for (const project of run.projects ?? []) {
        for (const dep of project.dependencies ?? []) {
          expect(inRun, `${project.name} → ${dep}`).toContain(dep);
        }
        if (project.teardown) expect(inRun).toContain(project.teardown);
      }
    }
  });

  it("runs every project on some runner, and the main suite unsharded nowhere", () => {
    const all = new Set(runs.flatMap((run) => names(run)));
    expect([...all].sort()).toEqual(names(config).sort());
    expect(names(runs[1] ?? {})).not.toContain("chromium");
  });
});
