import { describe, expect, it } from "vitest";

import type { FetchedModule } from "./install-set";
import {
  DependencyError,
  readRequiresFromConfig,
  readRequireVersionsFromConfig,
  resolveInstallSet,
} from "./install-set";
import { checkRequireVersions } from "./manifests";

describe("requireVersions", () => {
  it("reads the ranges from a module.config.ts", () => {
    expect(
      readRequireVersionsFromConfig(
        `requires: ["crm", "projects"],\n  requireVersions: {\n    crm: ">=1.4.0",\n    "projects": "^0.2.0",\n  },`,
      ),
    ).toEqual({ crm: ">=1.4.0", projects: "^0.2.0" });
    expect(readRequireVersionsFromConfig(`requires: ["crm"],`)).toEqual({});
  });

  it("names the update to run first when a required module is too old", () => {
    const portal = {
      slug: "client-portal",
      version: "0.3.1",
      requireVersions: { crm: ">=1.4.0" },
    };
    expect(
      checkRequireVersions([
        { slug: "crm", version: "1.2.1", requireVersions: {} },
        portal,
      ]),
    ).toEqual([
      "[client-portal] needs crm >=1.4.0; crm 1.2.1 is installed — update crm first (pnpm mod update crm)",
    ]);
    expect(
      checkRequireVersions([
        { slug: "crm", version: "1.4.1", requireVersions: {} },
        portal,
      ]),
    ).toEqual([]);
    // Missing modules are validateManifestSet's error, not repeated here.
    expect(checkRequireVersions([portal])).toEqual([]);
  });

  it("counts a release candidate and rejects a bad range", () => {
    expect(
      checkRequireVersions([
        { slug: "crm", version: "1.4.0-rc.1", requireVersions: {} },
        {
          slug: "client-portal",
          version: "0.3.1",
          requireVersions: { crm: ">=1.4.0-rc.1" },
        },
      ]),
    ).toEqual([]);
    expect(
      checkRequireVersions([
        {
          slug: "client-portal",
          version: "0.3.1",
          requireVersions: { crm: "newest" },
        },
      ]),
    ).toEqual([
      `[client-portal] requireVersions.crm "newest" isn't a valid semver range`,
    ]);
  });
});

describe("readRequiresFromConfig", () => {
  it("reads a one-line and a multi-line requires", () => {
    expect(readRequiresFromConfig(`requires: ["projects"],`)).toEqual([
      "projects",
    ]);
    expect(
      readRequiresFromConfig(
        `  requires: [\n    "billing",\n    'chat',\n  ],`,
      ),
    ).toEqual(["billing", "chat"]);
  });

  it("is empty without requires or with an empty list", () => {
    expect(readRequiresFromConfig(`slug: "x",`)).toEqual([]);
    expect(readRequiresFromConfig(`requires: [],`)).toEqual([]);
  });
});

/** A fake registry: slug → requires. `dream:<slug>` or a URL ending in it. */
function registry(
  mods: Record<string, string[]>,
  missing: Record<string, string> = {},
) {
  const fetched: string[] = [];
  const fetch = (source: string): Promise<FetchedModule<null>> => {
    fetched.push(source);
    const slug = source.replace(/^dream:/, "").replace(/^.*\//, "");
    if (missing[slug]) return Promise.reject(new Error(missing[slug]));
    const requires = mods[slug];
    if (!requires) return Promise.reject(new Error(`unknown ${slug}`));
    return Promise.resolve({ slug, requires, payload: null });
  };
  return { fetch, fetched };
}

const slugs = (mods: FetchedModule<null>[]) => mods.map((m) => m.slug);

describe("resolveInstallSet", () => {
  it("adds a missing dependency first, in the same set", async () => {
    const reg = registry({
      "projects-adapter-github": ["projects"],
      projects: [],
    });
    const set = await resolveInstallSet(["dream:projects-adapter-github"], {
      isInstalled: () => false,
      fetch: reg.fetch,
    });
    expect(slugs(set)).toEqual(["projects", "projects-adapter-github"]);
  });

  it("skips dependencies that are already installed", async () => {
    const reg = registry({ "projects-adapter-github": ["projects"] });
    const set = await resolveInstallSet(["dream:projects-adapter-github"], {
      isInstalled: (s) => s === "projects",
      fetch: reg.fetch,
    });
    expect(slugs(set)).toEqual(["projects-adapter-github"]);
    expect(reg.fetched).toEqual(["dream:projects-adapter-github"]);
  });

  it("resolves recursively and installs a shared dependency once", async () => {
    const reg = registry({
      a: ["b", "c"],
      b: ["c"],
      c: [],
      d: ["c"],
    });
    const set = await resolveInstallSet(["dream:a", "dream:d"], {
      isInstalled: () => false,
      fetch: reg.fetch,
    });
    expect(slugs(set)).toEqual(["c", "b", "a", "d"]);
    expect(reg.fetched.filter((s) => s === "dream:c")).toHaveLength(1);
  });

  it("doesn't loop on a cycle", async () => {
    const reg = registry({ a: ["b"], b: ["a"] });
    const set = await resolveInstallSet(["dream:a"], {
      isInstalled: () => false,
      fetch: reg.fetch,
    });
    expect(slugs(set)).toEqual(["b", "a"]);
  });

  it("names the dependency that can't be added", async () => {
    const reg = registry(
      { "projects-adapter-github": ["projects"] },
      {
        projects:
          "license inactive — updates paused (your plan does not include this module)",
      },
    );
    const err = await resolveInstallSet(["dream:projects-adapter-github"], {
      isInstalled: () => false,
      fetch: reg.fetch,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DependencyError);
    expect((err as Error).message).toBe(
      "projects-adapter-github requires the \"projects\" module, which isn't installed and couldn't be added: license inactive — updates paused (your plan does not include this module)",
    );
  });

  it("refuses a requested module that is already installed", async () => {
    const reg = registry({ crm: [] });
    await expect(
      resolveInstallSet(["dream:crm"], {
        isInstalled: (s) => s === "crm",
        fetch: reg.fetch,
      }),
    ).rejects.toThrow("modules/crm already exists");
  });
});
