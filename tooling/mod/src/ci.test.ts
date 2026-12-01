import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  dependencySources,
  parseWith,
  planKitRefs,
  readModuleBasics,
  readOfficialModules,
} from "./ci";
import { latestTag } from "./lifecycle";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

describe("planKitRefs", () => {
  const tags = [
    "v2.4.0-rc.1",
    "v2.6.0-rc.1",
    "v2.6.0",
    "v2.6.1",
    "v2.7.0",
    "v2.10.1",
    "v2.11.0-rc.1",
    "not-a-version",
  ];

  it("tests the oldest release and the newest version kitCompat allows", () => {
    expect(planKitRefs(tags, ">=2.6.0 <3")).toEqual(["v2.6.0", "v2.11.0-rc.1"]);
  });

  it("uses a release candidate as the newest, never as the lowest", () => {
    // Only a candidate satisfies the range: it is both ends.
    expect(planKitRefs(tags, ">=2.11.0-rc.1 <3")).toEqual(["v2.11.0-rc.1"]);
    expect(planKitRefs(["v2.6.0-rc.1", "v2.7.0"], ">=2.6.0-rc.1")).toEqual([
      "v2.7.0",
    ]);
  });

  it("is one ref when the range allows one version", () => {
    expect(planKitRefs(tags, "2.7.0")).toEqual(["v2.7.0"]);
  });

  it("is empty when no kit matches (the module claims an unreleased kit)", () => {
    expect(planKitRefs(tags, ">=2.12.0 <3")).toEqual([]);
  });

  it("accepts ls-remote's refs/tags/ and peeled names", () => {
    expect(
      planKitRefs(["refs/tags/v2.7.0", "refs/tags/v2.7.0^{}"], ">=2"),
    ).toEqual(["v2.7.0"]);
  });
});

describe("latestTag", () => {
  const tags = ["v1.2.0", "v1.3.0-rc.1", "1.1.0", "main", "v1.10.0-rc.2"];

  it("is the newest release for apps", () => {
    expect(latestTag(tags)).toBe("v1.2.0");
  });

  it("includes release candidates for module CI", () => {
    expect(latestTag(tags, { prerelease: true })).toBe("v1.10.0-rc.2");
  });

  it("prefers a release over its own candidate", () => {
    expect(latestTag(["v1.3.0-rc.1", "v1.3.0"], { prerelease: true })).toBe(
      "v1.3.0",
    );
  });

  it("is null without semver tags", () => {
    expect(latestTag(["main"])).toBeNull();
    expect(latestTag(["v1.0.0-rc.1"])).toBeNull();
  });
});

describe("parseWith / dependencySources", () => {
  it("splits slug=source and keeps the #ref", () => {
    expect(parseWith("crm=https://github.com/o/dream-mod-crm#v1.4.0")).toEqual([
      "crm",
      "https://github.com/o/dream-mod-crm#v1.4.0",
    ]);
    expect(() => parseWith("https://github.com/o/r")).toThrow(/slug>=/);
  });

  it("--with overrides the official list", () => {
    const map = dependencySources(
      [
        { slug: "crm", repo: "https://github.com/o/dream-mod-crm" },
        { slug: "projects", repo: "https://github.com/o/dream-mod-projects" },
      ],
      ["crm=https://github.com/o/dream-mod-crm#v1.4.0-rc.1"],
    );
    expect(map.get("crm")).toBe(
      "https://github.com/o/dream-mod-crm#v1.4.0-rc.1",
    );
    expect(map.get("projects")).toBe("https://github.com/o/dream-mod-projects");
    expect(map.get("billing")).toBeUndefined();
  });
});

describe("readModuleBasics", () => {
  it("reads slug and kitCompat without importing the config", () => {
    expect(
      readModuleBasics(
        `defineModule({\n  slug: "crm",\n  kitCompat: ">=2.5.0 <3",\n})`,
      ),
    ).toEqual({ slug: "crm", kitCompat: ">=2.5.0 <3" });
    expect(readModuleBasics(`slug: 'x-y'`)).toEqual({
      slug: "x-y",
      kitCompat: null,
    });
    expect(() => readModuleBasics("")).toThrow(/slug/);
  });
});

describe("official-modules.json", () => {
  it("parses, with unique slugs on GitHub", () => {
    const mods = readOfficialModules(repoRoot);
    expect(mods.length).toBeGreaterThan(0);
    expect(new Set(mods.map((m) => m.slug)).size).toBe(mods.length);
    for (const m of mods) expect(m.repo).toMatch(/^https:\/\/github\.com\//);
  });
});
