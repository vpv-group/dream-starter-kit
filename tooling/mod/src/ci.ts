import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import semver from "semver";
import { z } from "zod";

import { KIT_VERSION } from "@acme/config";

import { add, fetchModuleDir } from "./lifecycle";
import { toAbs } from "./paths";

/**
 * `pnpm mod ci <module-dir|repo-url>` — a module repo's CI, run from a kit checkout
 * (docs/MODULES.md → Module CI).
 *
 * It installs the module the way an app does (`mod add`): versions of shared
 * packages aligned to the kit's, kitCompat checked, the modules it requires
 * installed first, one `pnpm install` + `mod sync`. Then the gates an app's
 * CI runs on the install PR: typecheck, the module's lint and format, and the
 * unit tests. Because the logic ships with the kit, every module repo tests
 * against the install path of the kit version it is checked against, and a
 * new step reaches every module with the next kit release.
 *
 * Required modules come from (first match): `--with <slug>=<source>`, the
 * kit's official module list (official-modules.json), then the Dream
 * registry. Without a `#ref`, a GitHub source resolves to its newest tag,
 * release candidates included, so a change spanning repos is tested by
 * tagging `vX.Y.Z-rc.N` rather than by pointing CI at branches.
 */

const OFFICIAL_MODULES = "tooling/mod/official-modules.json";

const officialSchema = z.object({
  $comment: z.string().optional(),
  modules: z.array(
    z.object({
      slug: z.string().regex(/^[a-z][a-z0-9-]*$/),
      repo: z.string().url(),
    }),
  ),
});

export type OfficialModule = z.infer<typeof officialSchema>["modules"][number];

/** The kit's official module repos (empty when the file is missing). */
export function readOfficialModules(repoRoot: string): OfficialModule[] {
  const file = toAbs(repoRoot, OFFICIAL_MODULES);
  if (!existsSync(file)) return [];
  return officialSchema.parse(JSON.parse(readFileSync(file, "utf8"))).modules;
}

/**
 * `--with crm=https://github.com/o/r#v1.4.0` → ["crm", "https://…#v1.4.0"].
 * The source is anything `mod add` takes, or a local module checkout.
 */
export function parseWith(arg: string): [string, string] {
  const m = /^([a-z][a-z0-9-]*)=(.+)$/.exec(arg.trim());
  if (!m?.[1] || !m[2]) {
    throw new Error(
      `--with expects <slug>=<source> (a GitHub url[#ref], a local checkout, .zip or dream:<slug>), got "${arg}"`,
    );
  }
  return [m[1], m[2]];
}

/** Where `mod ci` fetches a required module from (undefined = registry). */
export function dependencySources(
  official: OfficialModule[],
  withArgs: string[],
): Map<string, string> {
  const map = new Map(official.map((m) => [m.slug, m.repo] as const));
  for (const arg of withArgs) {
    const [slug, source] = parseWith(arg);
    map.set(slug, source);
  }
  return map;
}

const SLUG = /slug:\s*["']([a-z][a-z0-9-]{1,30})["']/;
const KIT_COMPAT = /kitCompat:\s*["']([^"']+)["']/;

/** slug + kitCompat from a module.config.ts, read without importing it. */
export function readModuleBasics(configText: string): {
  slug: string;
  kitCompat: string | null;
} {
  const slug = SLUG.exec(configText)?.[1];
  if (!slug) throw new Error("could not read the slug from module.config.ts");
  return { slug, kitCompat: KIT_COMPAT.exec(configText)?.[1] ?? null };
}

/**
 * The kit versions a module's CI runs against, from its kitCompat and the
 * kit's tags (`vX.Y.Z`, `vX.Y.Z-rc.N`):
 *
 * - `lowest`: the oldest release (not a candidate) kitCompat allows, so the
 *   range's lower bound is a tested claim;
 * - `newest`: the newest version kitCompat allows, candidates included, so a
 *   module can test against a kit that is about to ship.
 *
 * Returned as tag names, deduplicated, oldest first. Empty when nothing
 * matches: the module claims a kit that doesn't exist yet.
 */
export function planKitRefs(tags: string[], kitCompat: string): string[] {
  const versions = [
    ...new Set(
      tags
        .map((t) => t.replace(/^refs\/tags\//, "").replace(/\^\{\}$/, ""))
        .filter((t) => t.startsWith("v") && semver.valid(t.slice(1)) !== null)
        .map((t) => t.slice(1)),
    ),
  ]
    .filter((v) => semver.satisfies(v, kitCompat, { includePrerelease: true }))
    .sort(semver.compare);
  const lowest = versions.find((v) => semver.prerelease(v) === null);
  const newest = versions.at(-1);
  return [...new Set([lowest, newest])]
    .filter((v): v is string => v !== undefined)
    .map((v) => `v${v}`);
}

/** Zip a module directory (without .git / node_modules) for `mod add`. */
function zipModule(moduleDir: string): { zip: string; cleanup: () => void } {
  const tmp = mkdtempSync(path.join(tmpdir(), "mod-ci-"));
  const zip = path.join(tmp, "module.zip");
  execFileSync(
    "zip",
    [
      "-qr",
      zip,
      ".",
      "-x",
      ".git/*",
      "-x",
      "*/node_modules/*",
      "-x",
      "node_modules/*",
    ],
    { cwd: moduleDir, stdio: "pipe" },
  );
  return { zip, cleanup: () => rmSync(tmp, { recursive: true, force: true }) };
}

function run(repoRoot: string, args: string[]): void {
  console.log(`\n$ pnpm ${args.join(" ")}`);
  execFileSync("pnpm", args, { cwd: repoRoot, stdio: "inherit" });
}

export interface CiOptions {
  /** `--with <slug>=<source>` overrides for required modules. */
  with?: string[];
  /** Install only; skip typecheck/lint/format/test. */
  gates?: boolean;
}

export async function ci(
  repoRoot: string,
  /** A module checkout, or its repo (GitHub url[#ref]). */
  moduleDirArg: string,
  opts: CiOptions = {},
): Promise<void> {
  // `pnpm mod …` runs from tooling/mod; resolve against where pnpm was run.
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  const base = process.env.INIT_CWD ?? process.cwd();
  // A directory, or a module repo (GitHub url[#ref]; newest tag, release
  // candidates included), as the kit's own CI tests its official modules.
  const local = path.resolve(base, moduleDirArg);
  const moduleDir = existsSync(local)
    ? local
    : await fetchModuleDir(repoRoot, moduleDirArg, { prerelease: true });
  const configFile = path.join(moduleDir, "module.config.ts");
  if (!existsSync(configFile)) {
    throw new Error(`${moduleDir} has no module.config.ts`);
  }
  const { slug, kitCompat } = readModuleBasics(
    readFileSync(configFile, "utf8"),
  );
  if (existsSync(toAbs(repoRoot, `modules/${slug}`))) {
    throw new Error(
      `modules/${slug} already exists in this kit checkout — mod ci needs a kit without it`,
    );
  }
  console.log(
    `mod ci: ${slug} (kitCompat ${kitCompat ?? "unset"}) on kit ${KIT_VERSION}`,
  );

  const sources = dependencySources(
    readOfficialModules(repoRoot),
    opts.with ?? [],
  );
  // A local checkout (`--with crm=../dream-mod-crm`) goes in as a zip too.
  const cleanups: (() => void)[] = [];
  for (const [dep, source] of sources) {
    const dir = path.resolve(base, source);
    if (existsSync(path.join(dir, "module.config.ts"))) {
      const zipped = zipModule(dir);
      cleanups.push(zipped.cleanup);
      sources.set(dep, zipped.zip);
    }
  }
  const { zip, cleanup } = zipModule(moduleDir);
  cleanups.push(cleanup);
  try {
    await add(repoRoot, zip, {
      prerelease: true,
      registryFirst: false,
      dependencySource: (dep) => sources.get(dep),
    });
  } finally {
    for (const done of cleanups) done();
  }

  if (opts.gates === false) return;
  const pkg = JSON.parse(
    readFileSync(toAbs(repoRoot, `modules/${slug}/package.json`), "utf8"),
  ) as { name?: string };
  const name = pkg.name ?? `@acme/mod-${slug}`;
  run(repoRoot, ["typecheck"]);
  // The module's own lint and format, as an app's CI runs them on the
  // install PR.
  run(repoRoot, ["-F", name, "--if-present", "lint"]);
  run(repoRoot, ["-F", name, "--if-present", "format"]);
  run(repoRoot, ["test"]);
  console.log(`\nmod ci: ${slug} installs and passes on kit ${KIT_VERSION}.`);
}
