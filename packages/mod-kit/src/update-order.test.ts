import { describe, expect, it } from "vitest";

import { defineModule } from "./manifest";
import { updateWaitsFor } from "./update-order";
import { validateManifest } from "./validate";

describe("updateWaitsFor", () => {
  const requires: Record<string, string[]> = {
    "client-portal": ["crm"],
    "projects-adapter-github": ["projects"],
    crm: [],
  };
  const of = (slug: string) => requires[slug];

  it("a module waits for required modules that have an update too", () => {
    const waits = updateWaitsFor(new Set(["crm", "client-portal"]), of);
    expect([...waits]).toEqual([["client-portal", ["crm"]]]);
  });

  it("nothing waits when the required module is current", () => {
    expect(updateWaitsFor(new Set(["client-portal"]), of).size).toBe(0);
  });

  it("only direct dependencies count; unknown modules are fine", () => {
    const waits = updateWaitsFor(
      new Set(["projects-adapter-github", "projects", "other"]),
      of,
    );
    expect([...waits]).toEqual([["projects-adapter-github", ["projects"]]]);
  });
});

describe("requireVersions", () => {
  const base = {
    slug: "client-portal",
    name: "Client Portal",
    version: "0.3.1",
    kitCompat: ">=2.11.0 <3",
  };

  it("defaults to none and accepts ranges for required modules", () => {
    expect(defineModule(base).requireVersions).toEqual({});
    expect(
      validateManifest(
        defineModule({
          ...base,
          requires: ["crm"],
          requireVersions: { crm: ">=1.4.0" },
        }),
      ),
    ).toEqual([]);
  });

  it("refuses a range for a module it doesn't require", () => {
    expect(
      validateManifest(
        defineModule({ ...base, requireVersions: { crm: ">=1.4.0" } }),
      ),
    ).toEqual([
      `[client-portal] requireVersions names "crm", which isn't in requires`,
    ]);
  });
});
