import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { ModulesLock } from "../lock";
import { commitTree } from "../git";
import { MOD_PATHS, toAbs } from "../paths";

/**
 * Modules the app removed stay removed when a kit release is merged.
 *
 * `pnpm mod remove <slug>` deletes `modules/<slug>/` and records the slug
 * under `tombstones` in modules.lock. The kit keeps shipping the module, so
 * a release that changed it brings its files back: modify/delete conflicts
 * for the files it changed, and plain additions (no conflict at all) for
 * files it added. A half-restored `modules/<slug>/` then breaks the update:
 * `pnpm mod sync` adds `@acme/mod-<slug>` to the apps for every directory
 * under modules/, and `pnpm install` fails because that package has no
 * package.json. And git's rename detection pairs the removed module's files
 * with an app module that started as a copy of it, carrying the release's
 * changes into the app's module (`-X no-renames` doesn't reliably stop it:
 * the `ort` backend of some git versions ignores it).
 *
 * So the kit-update job merges `prepareRelease`'s commit instead of the
 * release tag: the release plus one commit that puts every tombstoned
 * module back the way it was at the merge base. To git the release then
 * never changed the module, and the app's side (deleted, or moved into its
 * own module) wins with no conflict and nothing to pair. The tag stays an
 * ancestor, so later updates are normal three-way merges. After the merge,
 * `dropTombstonedModules` deletes anything still left under such a module
 * (a safety net), and `stripTombstonedDependencies` the hosts' entries.
 */

/** Host manifests that list one `@acme/mod-<slug>` per installed module. */
export const HOST_MANIFESTS = [
  "apps/nextjs/package.json",
  MOD_PATHS.expoPackageJson,
] as const;

function run(repoRoot: string, args: string[]): string {
  return execFileSync("git", ["-C", repoRoot, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

const moduleDir = (slug: string) => `${MOD_PATHS.modulesDir}/${slug}`;

/**
 * The slugs the app removed, read from the app's side of the merge (HEAD:
 * the working tree's modules.lock may hold conflict markers). A slug the
 * app installed again, or still has files for, isn't counted.
 */
export function tombstonedSlugs(repoRoot: string, rev = "HEAD"): string[] {
  let lock: Partial<ModulesLock>;
  try {
    lock = JSON.parse(
      run(repoRoot, ["show", `${rev}:${MOD_PATHS.rootLock}`]),
    ) as Partial<ModulesLock>;
  } catch {
    return [];
  }
  const installed = lock.modules ?? {};
  return Object.keys(lock.tombstones ?? {})
    .filter((slug) => /^[a-z][a-z0-9-]*$/.test(slug))
    .filter((slug) => !(slug in installed))
    .filter(
      (slug) =>
        run(repoRoot, [
          "ls-tree",
          "--name-only",
          rev,
          "--",
          moduleDir(slug),
        ]) === "",
    )
    .sort();
}

/** Message of the commit `prepareRelease` adds on top of a release. */
export const PREPARE_MESSAGE =
  "chore(kit): leave out modules this app removed\n\nmodules.lock tombstones these modules; the release's changes to them are\nnot merged (docs/UPDATING.md → Automatic update PRs).\n";

/**
 * The commit to merge instead of `ref` (a kit release): `ref` itself when
 * it doesn't touch a module the app removed, otherwise a commit on top of
 * it whose tombstoned `modules/<slug>/` match the merge base (removed
 * entirely with no single merge base, e.g. unrelated histories).
 */
export function prepareRelease(
  repoRoot: string,
  ref: string,
  opts: { head?: string; slugs?: string[] } = {},
): { commit: string; slugs: string[] } {
  const head = opts.head ?? "HEAD";
  const slugs = opts.slugs ?? tombstonedSlugs(repoRoot, head);
  const release = run(repoRoot, ["rev-parse", "--verify", `${ref}^{commit}`]);
  if (slugs.length === 0) return { commit: release, slugs: [] };
  let bases: string[] = [];
  try {
    bases = run(repoRoot, ["merge-base", "--all", head, release])
      .split("\n")
      .filter(Boolean);
  } catch {
    // No common history: nothing to restore, the module is just left out.
  }
  const base = bases.length === 1 ? bases[0] : undefined;
  const tmp = mkdtempSync(path.join(tmpdir(), "kit-prepare-"));
  const env = { ...process.env, GIT_INDEX_FILE: path.join(tmp, "index") };
  const withIndex = (args: string[], input?: string) =>
    execFileSync("git", ["-C", repoRoot, ...args], {
      encoding: "utf8",
      env,
      input,
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
  try {
    withIndex(["read-tree", release]);
    const touched: string[] = [];
    for (const slug of slugs) {
      const dir = moduleDir(slug);
      const atBase = base
        ? run(repoRoot, ["ls-tree", "-r", "--full-tree", base, "--", dir])
        : "";
      const atRelease = run(repoRoot, [
        "ls-tree",
        "-r",
        "--full-tree",
        release,
        "--",
        dir,
      ]);
      if (atBase === atRelease) continue;
      withIndex(["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", dir]);
      if (atBase) withIndex(["update-index", "--index-info"], `${atBase}\n`);
      touched.push(slug);
    }
    if (touched.length === 0) return { commit: release, slugs: [] };
    const tree = withIndex(["write-tree"]);
    return {
      commit: commitTree(repoRoot, [
        tree,
        "-p",
        release,
        "-m",
        PREPARE_MESSAGE,
      ]),
      slugs: touched,
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * During a kit merge: delete (from the index and the working tree) every
 * file the release brought back under a tombstoned module, conflicted or
 * not. Nothing is recorded under .dream-update/conflicts: the app removed
 * the module on purpose. Returns the slugs and the files removed.
 */
export function dropTombstonedModules(
  repoRoot: string,
  slugs = tombstonedSlugs(repoRoot),
): { slugs: string[]; files: string[] } {
  const dropped: string[] = [];
  const files = new Set<string>();
  for (const slug of slugs) {
    const dir = moduleDir(slug);
    const tracked = run(repoRoot, ["ls-files", "--", dir])
      .split("\n")
      .filter(Boolean);
    const onDisk = existsSync(toAbs(repoRoot, dir));
    if (tracked.length === 0 && !onDisk) continue;
    if (tracked.length > 0) {
      // Unmerged entries (every stage) go too: the conflict is resolved as
      // a deletion.
      run(repoRoot, [
        "rm",
        "-r",
        "-q",
        "--cached",
        "--ignore-unmatch",
        "--",
        dir,
      ]);
    }
    rmSync(toAbs(repoRoot, dir), { recursive: true, force: true });
    for (const f of tracked) files.add(f);
    dropped.push(slug);
  }
  return { slugs: dropped, files: [...files].sort() };
}

/**
 * Remove a tombstoned module's `@acme/mod-<slug>` from the host manifests.
 * A three-way merge normally keeps the app's removal; this covers the rest,
 * because `pnpm install` runs before `pnpm mod sync` (which drops the
 * entries of modules that aren't under modules/) in the regenerate step.
 * Skips a manifest that isn't valid JSON (still conflicted). Returns the
 * manifests changed.
 */
export function stripTombstonedDependencies(
  repoRoot: string,
  slugs: string[],
): string[] {
  if (slugs.length === 0) return [];
  const names = new Set(slugs.map((s) => `@acme/mod-${s}`));
  const changed: string[] = [];
  for (const rel of HOST_MANIFESTS) {
    const file = toAbs(repoRoot, rel);
    if (!existsSync(file)) continue;
    let pkg: Record<string, unknown>;
    try {
      pkg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    } catch {
      continue;
    }
    let touched = false;
    for (const field of [
      "dependencies",
      "devDependencies",
      "peerDependencies",
      "optionalDependencies",
    ]) {
      const deps = pkg[field];
      if (typeof deps !== "object" || deps === null) continue;
      for (const name of Object.keys(deps)) {
        if (names.has(name)) {
          delete (deps as Record<string, unknown>)[name];
          touched = true;
        }
      }
    }
    if (!touched) continue;
    writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
    run(repoRoot, ["add", "--", rel]);
    changed.push(rel);
  }
  return changed;
}
