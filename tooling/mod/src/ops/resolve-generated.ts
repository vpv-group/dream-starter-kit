import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { CONFLICTS_DIR } from "@acme/mod-kit";

import type { MigrationPins } from "../lock";
import { writePins } from "../lock";
import { MOD_PATHS } from "../paths";

/**
 * Kit update conflicts in GENERATED files are not real conflicts: take the
 * release's side and regenerate after the merge (module-ops.yml runs
 * pnpm install, mod sync, db:gen-migrations, both gen-types and
 * generate:importmap). Two files that list what both sides added are
 * merged instead: the Payload migrations index and the migration pins
 * (`mergeMigrationIndex`, `mergePins`). Only hand-written files are left for
 * a person (docs/UPDATING.md → Conflict hotspots).
 */

const GENERATED = [
  /^pnpm-lock\.yaml$/,
  /^packages\/cms\/src\/payload-types\.ts$/,
  /^packages\/api\/src\/types\.ts$/,
  /^apps\/nextjs\/src\/lib\/db\/supabase-migrations\.generated\.json$/,
  /^apps\/nextjs\/mod-packages\.generated\.json$/,
  // Payload's admin import map (payload generate:importmap).
  /^apps\/nextjs\/src\/app\/\(payload\)\/admin\/importMap\.js$/,
  /(^|\/)[^/]+\.generated\.[a-z]+$/,
];

export function isGeneratedFile(file: string): boolean {
  return GENERATED.some((re) => re.test(file));
}

export function splitConflicts(files: string[]): {
  generated: string[];
  manual: string[];
} {
  const generated: string[] = [];
  const manual: string[] = [];
  for (const f of files) (isGeneratedFile(f) ? generated : manual).push(f);
  return { generated, manual };
}

/** Lists both sides add to: merged, never "theirs". */
export const PAYLOAD_MIGRATIONS_DIR = "apps/nextjs/src/payload/migrations";
export const PAYLOAD_MIGRATIONS_INDEX = `${PAYLOAD_MIGRATIONS_DIR}/index.ts`;

function migrationNames(index: string): string[] {
  return [...index.matchAll(/name:\s*['"]([^'"]+)['"]/g)].map(
    (m) => m[1] ?? "",
  );
}

/**
 * The Payload migrations index both sides would have, as a three-way merge
 * of its entries: a migration both sides list stays, one either side added
 * comes in, and one either side REMOVED stays out, even when the other side
 * changed its file (git then leaves that file in the tree as a
 * modify/delete conflict, and a plain union would bring it back). Only
 * entries whose file is in the merged tree are kept. Written the way
 * `payload migrate:create` writes it. `base` is "" when there's no common
 * ancestor (a first, unrelated-history merge): then it's a union.
 */
export function mergeMigrationIndex(
  base: string,
  ours: string,
  theirs: string,
  exists: (name: string) => boolean,
): string {
  const inBase = new Set(migrationNames(base));
  const inOurs = new Set(migrationNames(ours));
  const inTheirs = new Set(migrationNames(theirs));
  const names = [...new Set([...inOurs, ...inTheirs])]
    .filter((n) => (inOurs.has(n) && inTheirs.has(n)) || !inBase.has(n))
    .filter(exists)
    .sort();
  const imports = names
    .map((n) => `import * as migration_${n} from './${n}';\n`)
    .join("");
  const entries = names
    .map(
      (n) =>
        `  {\n    up: migration_${n}.up,\n    down: migration_${n}.down,\n    name: '${n}',\n  },\n`,
    )
    .join("");
  return `${imports}\nexport const migrations = [\n${entries}];\n`;
}

/**
 * Migration pins from both sides: the app's own modules keep their pins
 * (re-pinning them would rename migrations the database already ran), and
 * the release's pins win where both pin the same file.
 */
export function mergePins(
  ours: MigrationPins,
  theirs: MigrationPins,
): MigrationPins {
  return { pins: { ...ours.pins, ...theirs.pins } };
}

function git(repoRoot: string, args: string[]): string {
  return execFileSync("git", ["-C", repoRoot, ...args], {
    encoding: "utf8",
  }).trim();
}

/**
 * During a conflicted merge: resolve generated files to the incoming side
 * ("theirs" = the kit release) and stage them. Returns what's left.
 */
export function resolveGeneratedConflicts(repoRoot: string): {
  resolved: string[];
  remaining: string[];
} {
  const conflicted = git(repoRoot, ["diff", "--name-only", "--diff-filter=U"])
    .split("\n")
    .filter(Boolean);
  const { generated, manual: unresolved } = splitConflicts(conflicted);
  const manual: string[] = [];
  const merged: string[] = [];
  // ":1:" is the common ancestor, ":2:" ours (the app), ":3:" theirs (the
  // release).
  const side = (file: string, stage: 1 | 2 | 3) =>
    git(repoRoot, ["show", `:${stage}:${file}`]);
  const base = (file: string) => {
    try {
      return side(file, 1);
    } catch {
      return ""; // no common ancestor for this file
    }
  };
  for (const file of unresolved) {
    try {
      if (file === PAYLOAD_MIGRATIONS_INDEX) {
        const dir = path.join(repoRoot, PAYLOAD_MIGRATIONS_DIR);
        writeFileSync(
          path.join(repoRoot, file),
          mergeMigrationIndex(base(file), side(file, 2), side(file, 3), (n) =>
            existsSync(path.join(dir, `${n}.ts`)),
          ),
        );
      } else if (file === MOD_PATHS.migrationPins) {
        writePins(
          repoRoot,
          mergePins(
            JSON.parse(side(file, 2)) as MigrationPins,
            JSON.parse(side(file, 3)) as MigrationPins,
          ),
        );
      } else {
        manual.push(file);
        continue;
      }
      git(repoRoot, ["add", "--", file]);
      merged.push(file);
    } catch {
      // A side is missing or unreadable: leave it for a person.
      manual.push(file);
    }
  }
  for (const file of generated) {
    try {
      git(repoRoot, ["checkout", "--theirs", "--", file]);
      git(repoRoot, ["add", "--", file]);
    } catch {
      // Deleted on one side: keep it as a manual conflict.
      manual.push(file);
    }
  }
  return {
    resolved: [...generated.filter((f) => !manual.includes(f)), ...merged],
    remaining: manual,
  };
}

/**
 * Where an update PR records what it could not merge by itself: for each
 * hand-written file both sides changed, the release's change as a patch
 * (`<file>.patch`, base → release) or, with no common ancestor, the
 * release's whole file (`<file>.release`). The PR's tree keeps the app's
 * side, so it builds and its checks mean something; a person or an agent
 * applies these (docs/UPDATING.md → Finishing an update) and deletes the
 * folder. While it exists the PR never merges itself (decide-merge.ts).
 */
export { CONFLICTS_DIR };

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const isObject = (v: unknown): v is Record<string, Json> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Fields of a package.json where the release wins a real disagreement. */
const RELEASE_WINS =
  /^(dependencies|devDependencies|peerDependencies|optionalDependencies|pnpm|engines|packageManager|catalog|catalogs)(\.|$)/;

/**
 * A three-way merge of two JSON documents, key by key: what only one side
 * changed comes in; where both changed the same key differently, the
 * release wins for dependency versions and engines (the release's code
 * needs them) and the app wins for everything else (its name, scripts,
 * own settings). Arrays are values, not merged.
 */
export function mergeJson(
  base: Json | undefined,
  ours: Json | undefined,
  theirs: Json | undefined,
  at = "",
): Json | undefined {
  if (same(ours, theirs)) return ours;
  if (same(ours, base)) return theirs;
  if (same(theirs, base)) return ours;
  if (isObject(ours) && isObject(theirs)) {
    const b = isObject(base) ? base : {};
    const out: Record<string, Json> = {};
    const keys = [...new Set([...Object.keys(ours), ...Object.keys(theirs)])];
    for (const key of keys) {
      const merged = mergeJson(
        b[key],
        ours[key],
        theirs[key],
        at ? `${at}.${key}` : key,
      );
      if (merged !== undefined) out[key] = merged;
    }
    return out;
  }
  return RELEASE_WINS.test(at) ? theirs : ours;
}

/** package.json, merged with `mergeJson` and written like pnpm writes it. */
export function mergePackageJson(
  base: string,
  ours: string,
  theirs: string,
): string {
  const parse = (s: string): Json | undefined =>
    s.trim() ? (JSON.parse(s) as Json) : undefined;
  const merged = mergeJson(parse(base), parse(ours), parse(theirs));
  return `${JSON.stringify(merged, null, 2)}\n`;
}

/**
 * JSON files merged key by key instead of kept: every package.json, and
 * modules.lock (`pnpm mod sync` rewrites its `modules` from what's under
 * modules/ afterwards; a module the app removed stays out of it, and its
 * tombstone stays).
 */
const isMergedJson = (file: string) =>
  /(^|\/)package\.json$/.test(file) || file === MOD_PATHS.rootLock;

/**
 * During a conflicted merge, after `resolveGeneratedConflicts`: merge
 * package.json files and modules.lock structurally, keep the app's side of every other file
 * still in conflict (an app deletion stays deleted), and record the
 * release's change under CONFLICTS_DIR. Leaves nothing unmerged, so the
 * workflow can regenerate and CI runs on a tree without markers.
 */
export function keepAppSide(
  repoRoot: string,
  files: string[],
): { merged: string[]; kept: string[] } {
  const stage = (file: string, n: 1 | 2 | 3): string | null => {
    try {
      // Quiet: a side that doesn't have the file is expected here.
      return execFileSync("git", ["-C", repoRoot, "show", `:${n}:${file}`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).replace(/\n$/, "");
    } catch {
      return null;
    }
  };
  const merged: string[] = [];
  const kept: string[] = [];
  for (const file of files) {
    const base = stage(file, 1);
    const ours = stage(file, 2);
    const theirs = stage(file, 3);
    if (isMergedJson(file) && ours !== null && theirs !== null) {
      try {
        writeFileSync(
          path.join(repoRoot, file),
          mergePackageJson(base ?? "", ours, theirs),
        );
        git(repoRoot, ["add", "--", file]);
        merged.push(file);
        continue;
      } catch {
        // Not valid JSON on a side: treat it like any other file.
      }
    }
    // The release's side, for whoever finishes the update.
    const record = path.join(repoRoot, CONFLICTS_DIR, file);
    mkdirSync(path.dirname(record), { recursive: true });
    if (theirs === null) {
      writeFileSync(`${record}.deleted`, "The release deletes this file.\n");
    } else if (base !== null) {
      const tmp = mkdtempSync(path.join(tmpdir(), "conflict-"));
      try {
        writeFileSync(path.join(tmp, "a"), `${base}\n`);
        writeFileSync(path.join(tmp, "b"), `${theirs}\n`);
        const diff = gitDiffNoIndex(tmp);
        writeFileSync(`${record}.patch`, nameDiffHeaders(diff, file));
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    } else {
      writeFileSync(`${record}.release`, `${theirs}\n`);
    }
    if (ours === null) {
      git(repoRoot, ["rm", "-q", "--cached", "--ignore-unmatch", "--", file]);
      rmSync(path.join(repoRoot, file), { force: true });
    } else {
      git(repoRoot, ["checkout", "--ours", "--", file]);
      git(repoRoot, ["add", "--", file]);
    }
    kept.push(file);
  }
  if (kept.length > 0) git(repoRoot, ["add", "--", CONFLICTS_DIR]);
  return { merged, kept };
}

/**
 * Puts `file` in the headers of a `git diff --no-index a b`. Each header
 * line is replaced whole, never by substring: a path can itself contain
 * `a/a` or `b/b` (`lib/db/bootstrap.ts`). Hunk lines are left as they are.
 */
export function nameDiffHeaders(diff: string, file: string): string {
  const names: Record<string, string> = {
    "diff --git a/a b/b": `diff --git a/${file} b/${file}`,
    "--- a/a": `--- a/${file}`,
    "+++ b/b": `+++ b/${file}`,
  };
  // Only the header, before the first hunk: a changed line can read the same.
  const hunk = diff.search(/^@@/m);
  const head = hunk === -1 ? diff : diff.slice(0, hunk);
  const body = hunk === -1 ? "" : diff.slice(hunk);
  return (
    head.replace(
      /^(diff --git a\/a b\/b|--- a\/a|\+\+\+ b\/b)$/gm,
      (line) => names[line] ?? line,
    ) + body
  );
}

/**
 * `git diff --no-index a b`, run in `dir` so the headers read `a/a` and
 * `b/b`. It exits 1 when the files differ: that's the output.
 */
function gitDiffNoIndex(dir: string): string {
  try {
    return execFileSync("git", ["diff", "--no-index", "--", "a", "b"], {
      cwd: dir,
      encoding: "utf8",
    });
  } catch (err) {
    const out = (err as { stdout?: string }).stdout;
    if (typeof out === "string") return out;
    throw err;
  }
}
