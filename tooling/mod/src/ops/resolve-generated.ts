import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";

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
