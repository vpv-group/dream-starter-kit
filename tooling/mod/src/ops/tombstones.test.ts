import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { findRepoRoot } from "../paths";
import {
  CONFLICTS_DIR,
  keepAppSide,
  resolveGeneratedConflicts,
} from "./resolve-generated";
import {
  dropTombstonedModules,
  prepareRelease,
  stripTombstonedDependencies,
  tombstonedSlugs,
} from "./tombstones";

const git = (cwd: string, args: string[]) =>
  execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

function write(root: string, file: string, text: string) {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
}

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
const read = (root: string, file: string) =>
  readFileSync(path.join(root, file), "utf8");

// How module-ops.yml's kit-update job merges a release: `mod ops
// kit-prepare`'s commit, without committing, so the resolver always runs.
const KIT_MERGE = ["merge", "--no-commit", "--no-ff"];

/** kit-prepare, then the merge; true when git reported conflicts. */
function kitMerge(root: string, ref = "release"): boolean {
  const { commit } = prepareRelease(root, ref);
  try {
    git(root, [...KIT_MERGE, commit]);
    return false;
  } catch {
    return true;
  }
}

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

const lock = (modules: string[], tombstones: string[], version = "1.0.0") =>
  json({
    lockVersion: 1,
    modules: Object.fromEntries(
      modules.map((m) => [m, { version, stubs: [] }]),
    ),
    tombstones: Object.fromEntries(
      tombstones.map((t) => [t, { removedAtVersion: "1.0.0" }]),
    ),
  });

const adapterPkg = (version: string) =>
  json({
    name: "@acme/mod-adapter",
    version,
    private: true,
    dependencies: { "@acme/mod-kit": "workspace:*" },
  });

const host = (deps: string[]) =>
  json({
    name: "@acme/nextjs",
    dependencies: Object.fromEntries(
      deps.map((d) => [d, "workspace:*"] as const),
    ),
  });

/**
 * A kit with modules `adapter` and `other`; an app that removed `adapter`
 * (tombstoned) and added `mine`, started as a copy of it; a release that
 * changes both kit modules and adds a file to `adapter`.
 */
function scenario() {
  const root = mkdtempSync(path.join(tmpdir(), "kit-tomb-"));
  roots.push(root);
  git(root, ["init", "-q", "-b", "main"]);
  git(root, ["config", "user.email", "t@t"]);
  git(root, ["config", "user.name", "t"]);
  const adapterSrc = Array.from({ length: 30 }, (_, i) => `line ${i}`).join(
    "\n",
  );
  write(root, "modules.lock", lock(["adapter", "other"], []));
  write(root, "modules/adapter/package.json", adapterPkg("1.0.0"));
  write(root, "modules/adapter/module.config.ts", `${adapterSrc}\n`);
  write(root, "modules/other/index.ts", "one\ntwo\nthree\n");
  write(
    root,
    "apps/nextjs/package.json",
    host(["@acme/mod-adapter", "@acme/mod-kit", "@acme/mod-other"]),
  );
  write(
    root,
    "apps/expo/package.json",
    host(["@acme/mod-adapter", "@acme/mod-kit", "@acme/mod-other"]),
  );
  git(root, ["add", "-A"]);
  git(root, ["commit", "-qm", "base"]);

  git(root, ["checkout", "-qb", "release"]);
  write(root, "modules.lock", lock(["adapter", "other"], [], "1.1.0"));
  write(root, "modules/adapter/package.json", adapterPkg("1.1.0"));
  write(
    root,
    "modules/adapter/module.config.ts",
    `${adapterSrc.replace("line 3", "line 3 (kit)")}\n`,
  );
  write(root, "modules/adapter/src/new.ts", "export const added = 1;\n");
  write(root, "modules/other/index.ts", "one\nTWO (kit)\nthree\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-qm", "release"]);

  git(root, ["checkout", "-q", "main"]);
  // `pnpm mod remove adapter`, then the app's own module, copied from it.
  git(root, ["mv", "modules/adapter", "modules/mine"]);
  write(
    root,
    "modules/mine/package.json",
    adapterPkg("1.0.0").replace("mod-adapter", "mod-mine"),
  );
  write(root, "modules.lock", lock(["mine", "other"], ["adapter"]));
  write(root, "modules/other/index.ts", "one\nTWO (app)\nthree\n");
  write(
    root,
    "apps/nextjs/package.json",
    host(["@acme/mod-kit", "@acme/mod-mine", "@acme/mod-other"]),
  );
  write(
    root,
    "apps/expo/package.json",
    host(["@acme/mod-kit", "@acme/mod-mine", "@acme/mod-other"]),
  );
  git(root, ["add", "-A"]);
  git(root, ["commit", "-qm", "mine"]);
  return root;
}

/** What module-ops.yml's `resolve-generated --keep-app-side` runs. */
function resolve(root: string) {
  const tombstoned = dropTombstonedModules(root);
  const { remaining } = resolveGeneratedConflicts(root);
  const { kept } = keepAppSide(root, remaining);
  const stripped = stripTombstonedDependencies(root, tombstoned.slugs);
  return { tombstoned, kept, stripped };
}

const unmerged = (root: string) =>
  git(root, ["diff", "--name-only", "--diff-filter=U"]);

describe("kit merges and modules the app removed", () => {
  it("reads the app's tombstones, not modules it installed again", () => {
    const root = scenario();
    expect(tombstonedSlugs(root)).toEqual(["adapter"]);
    write(root, "modules.lock", lock(["adapter", "other"], ["adapter"]));
    write(root, "modules/adapter/x.ts", "x\n");
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "added again"]);
    expect(tombstonedSlugs(root)).toEqual([]);
  });

  it("keeps a tombstoned module deleted: no conflicts, nothing recorded", () => {
    const root = scenario();
    kitMerge(root);
    const { tombstoned, kept } = resolve(root);

    // The release's changed files and the file it added never come back.
    expect(git(root, ["ls-files", "--", "modules/adapter"])).toBe("");
    expect(existsSync(path.join(root, "modules/adapter"))).toBe(false);
    expect(tombstoned.slugs).toEqual([]); // nothing left for the safety net
    expect(unmerged(root)).toBe("");
    // Nothing about the removed module is left for a person.
    expect(kept).toEqual(["modules/other/index.ts"]);
    expect(existsSync(path.join(root, CONFLICTS_DIR, "modules/adapter"))).toBe(
      false,
    );
    // The app's lock keeps its tombstone and doesn't get the module back.
    const merged = JSON.parse(read(root, "modules.lock")) as {
      modules: Record<string, unknown>;
      tombstones: Record<string, unknown>;
    };
    expect(Object.keys(merged.modules).sort()).toEqual(["mine", "other"]);
    expect(Object.keys(merged.tombstones)).toEqual(["adapter"]);
    // The hosts don't depend on the removed module.
    for (const app of ["apps/nextjs", "apps/expo"]) {
      expect(read(root, `${app}/package.json`)).not.toContain(
        "@acme/mod-adapter",
      );
    }
    // The release is still an ancestor, so the next update is a plain
    // three-way merge.
    git(root, ["commit", "-qm", "merge"]);
    expect(() =>
      git(root, ["merge-base", "--is-ancestor", "release", "HEAD"]),
    ).not.toThrow();
  });

  it("doesn't move the removed module's changes onto the app's copy", () => {
    const root = scenario();
    kitMerge(root);
    expect(unmerged(root)).not.toContain("modules/mine/");
    resolve(root);
    expect(JSON.parse(read(root, "modules/mine/package.json"))).toMatchObject({
      name: "@acme/mod-mine",
      version: "1.0.0",
    });
    expect(read(root, "modules/mine/module.config.ts")).not.toContain("(kit)");
    expect(existsSync(path.join(root, "modules/mine/src/new.ts"))).toBe(false);
  });

  // Why kit-prepare exists: merging the tag itself lets rename detection
  // carry the removed module's changes into the app's copy of it, or bring
  // its files back (`-X no-renames` is ignored by some git versions' ort
  // backend).
  it("merging the tag itself would touch the app's copy or bring files back", () => {
    const root = scenario();
    try {
      git(root, [...KIT_MERGE, "-X", "no-renames", "release"]);
    } catch {
      // conflicts expected
    }
    const touched =
      unmerged(root) +
      read(root, "modules/mine/module.config.ts") +
      git(root, ["ls-files", "--", "modules/adapter"]);
    expect(touched).toMatch(/modules\/mine\/|\(kit\)|modules\/adapter\//);
  });

  it("leaves the release as is when the app removed nothing it touches", () => {
    const root = scenario();
    const sha = git(root, ["rev-parse", "release"]);
    expect(prepareRelease(root, "release", { slugs: [] }).commit).toBe(sha);
    // A tombstoned module the release doesn't have: no extra commit.
    expect(
      prepareRelease(root, "release", { slugs: ["not-in-kit"] }).commit,
    ).toBe(sha);
    // One it changed: a commit on top of the release.
    const prepared = prepareRelease(root, "release");
    expect(prepared.slugs).toEqual(["adapter"]);
    expect(git(root, ["rev-parse", `${prepared.commit}^`])).toBe(sha);
  });

  it("still records a removed file that isn't under a removed module", () => {
    const root = scenario();
    git(root, ["rm", "-q", "modules/other/index.ts"]);
    git(root, ["commit", "-qm", "drop other's index"]);
    kitMerge(root);
    const { kept } = resolve(root);
    expect(kept).toContain("modules/other/index.ts");
    expect(existsSync(path.join(root, "modules/other/index.ts"))).toBe(false);
    expect(
      read(root, `${CONFLICTS_DIR}/modules/other/index.ts.patch`),
    ).toContain("+TWO (kit)");
    expect(unmerged(root)).toBe("");
  });

  it("deletes what a plain merge brings back under a removed module (safety net)", () => {
    const root = mkdtempSync(path.join(tmpdir(), "kit-tomb-clean-"));
    roots.push(root);
    git(root, ["init", "-q", "-b", "main"]);
    git(root, ["config", "user.email", "t@t"]);
    git(root, ["config", "user.name", "t"]);
    write(root, "modules.lock", lock(["adapter"], []));
    write(root, "modules/adapter/package.json", adapterPkg("1.0.0"));
    write(root, "README.md", "base\n");
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "base"]);
    git(root, ["checkout", "-qb", "release"]);
    write(root, "modules/adapter/src/new.ts", "export const added = 1;\n");
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "release"]);
    git(root, ["checkout", "-q", "main"]);
    git(root, ["rm", "-rq", "modules/adapter"]);
    write(root, "modules.lock", lock([], ["adapter"]));
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "removed"]);

    git(root, [...KIT_MERGE, "release"]); // clean, without kit-prepare
    expect(existsSync(path.join(root, "modules/adapter/src/new.ts"))).toBe(
      true,
    );
    expect(resolve(root).tombstoned.slugs).toEqual(["adapter"]);
    expect(existsSync(path.join(root, "modules/adapter"))).toBe(false);
    git(root, ["commit", "-qm", "merge"]);
    expect(git(root, ["ls-tree", "-r", "--name-only", "HEAD"])).not.toContain(
      "modules/adapter",
    );
  });

  it("is how module-ops.yml merges a kit release", () => {
    const workflow = readFileSync(
      path.join(findRepoRoot(), ".github/workflows/module-ops.yml"),
      "utf8",
    );
    const lines = workflow.split("\n").filter((l) => !l.trim().startsWith("#"));
    expect(
      lines.some((l) => l.includes('mod ops kit-prepare --ref "$REF"')),
    ).toBe(true);
    const merge = lines.find((l) => /git merge .*"\$MERGE_REF"/.test(l));
    expect(merge).toBeDefined();
    for (const opt of KIT_MERGE.slice(1)) expect(merge).toContain(opt);
  });
});
