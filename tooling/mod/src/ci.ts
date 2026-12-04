import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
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
 * unit tests. With `--rls`, it then boots a local Supabase in the kit (as
 * the kit's `integration` job does), so the module's migrations apply, and
 * runs the module's `tests/rls` suites with the kit's database checks.
 * Because the logic ships with the kit, every module repo tests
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

function run(
  repoRoot: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): void {
  console.log(`\n$ pnpm ${args.join(" ")}`);
  execFileSync("pnpm", args, { cwd: repoRoot, stdio: "inherit", env });
}

/** The kit's checks that run with a module's RLS suites. */
export const KIT_RLS_CHECKS = ["tooling/rls-tests/src/definer-guards.test.ts"];

export type RlsPlan =
  | { run: true; filters: string[]; reason: string }
  | { run: false; reason: string };

/**
 * Whether `mod ci --rls` boots Supabase for a module, and which suites
 * `pnpm test:rls` then runs (vitest file filters):
 *
 * - the module's own `tests/rls/**\/*.test.ts` (never those of the modules it
 *   requires: they are tested in their own repos);
 * - the kit's SECURITY DEFINER guard check, plus the database advisors
 *   `pnpm test:rls` always runs first (advisory here, as in apps).
 *
 * A module with migrations but no RLS tests still boots: its migrations
 * must apply on a fresh database. One with neither skips the step.
 */
export function planRls(
  slug: string,
  files: { rlsTests: string[]; migrations: string[] },
): RlsPlan {
  const tests = files.rlsTests.filter((f) => f.endsWith(".test.ts"));
  const migrations = files.migrations.filter((f) => f.endsWith(".sql"));
  if (tests.length > 0) {
    return {
      run: true,
      filters: [`modules/${slug}/tests/rls/`, ...KIT_RLS_CHECKS],
      reason: `${tests.length} RLS test file(s)`,
    };
  }
  if (migrations.length > 0) {
    return {
      run: true,
      filters: [...KIT_RLS_CHECKS],
      reason: "migrations but no tests/rls: applying them and the kit checks",
    };
  }
  return { run: false, reason: "no tests/rls and no migrations" };
}

/** `KEY=value` / `KEY="value"` from a dotenv file or `supabase status -o env`. */
export function readEnvValue(text: string, key: string): string | undefined {
  const m = new RegExp(`^${key}=(.*)$`, "m").exec(text);
  if (!m?.[1]) return undefined;
  const value = m[1].trim().replace(/^(["'])(.*)\1$/, "$2");
  return value === "" ? undefined : value;
}

/**
 * The environment `pnpm test:rls` runs with in `mod ci`:
 *
 * - `SUPABASE_JWT_SECRET`, so module MCP caller tests (`ctx.asCaller()`) run
 *   instead of skipping: from the environment, else the .env `dev:setup`
 *   wrote, else `supabase status` (the local stack's secret);
 * - `DREAM_ADVISORS_STRICT=0`: advisors report, as in an app. A module's
 *   warning fails its own `pnpm db:advisors`, not its CI (the kit's own CI
 *   would otherwise be strict on the kit repository).
 */
export function rlsEnv(
  base: NodeJS.ProcessEnv,
  sources: { dotenv?: string; status?: string },
): NodeJS.ProcessEnv {
  const fromEnv = base.SUPABASE_JWT_SECRET?.trim()
    ? base.SUPABASE_JWT_SECRET
    : undefined;
  const secret =
    fromEnv ??
    (sources.dotenv
      ? readEnvValue(sources.dotenv, "SUPABASE_JWT_SECRET")
      : undefined) ??
    (sources.status ? readEnvValue(sources.status, "JWT_SECRET") : undefined);
  return {
    ...base,
    DREAM_ADVISORS_STRICT: "0",
    ...(secret ? { SUPABASE_JWT_SECRET: secret } : {}),
  };
}

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: "utf8" });
}

/**
 * Boot Supabase in this kit checkout, run the module's RLS suites, stop it.
 * Refuses to touch a stack that is already running for this checkout's
 * project: `pnpm mod ci` belongs in a clean clone, and stopping it would
 * throw away that stack's data.
 */
function runRls(repoRoot: string, slug: string): void {
  const moduleDir = toAbs(repoRoot, `modules/${slug}`);
  const plan = planRls(slug, {
    rlsTests: listFiles(path.join(moduleDir, "tests/rls")),
    migrations: listFiles(path.join(moduleDir, "supabase/migrations")),
  });
  if (!plan.run) {
    console.log(`\nmod ci: RLS step skipped for ${slug} (${plan.reason}).`);
    return;
  }
  console.log(`\nmod ci: RLS step for ${slug} (${plan.reason}).`);
  const running = spawnSync("supabase", ["status"], {
    cwd: repoRoot,
    stdio: "ignore",
  });
  if (running.error) {
    throw new Error(
      "mod ci --rls needs the Supabase CLI (and Docker): https://supabase.com/docs/guides/local-development/cli/getting-started",
    );
  }
  if (running.status === 0) {
    throw new Error(
      "mod ci --rls: a Supabase stack is already running for this checkout's project. It boots and then stops (and wipes) its own, so run it in a clean kit clone with no stack running.",
    );
  }
  try {
    // The kit's CI bootstrap: `supabase start` (kit + module migrations, on
    // a fresh database), Postgres TLS, a ci-profile .env.
    run(repoRoot, ["dev:setup", "--profile", "ci"]);
    const envFile = toAbs(repoRoot, ".env");
    const status = spawnSync("supabase", ["status", "-o", "env"], {
      cwd: repoRoot,
      encoding: "utf8",
    });
    const env = rlsEnv(process.env, {
      dotenv: existsSync(envFile) ? readFileSync(envFile, "utf8") : undefined,
      status: status.status === 0 ? status.stdout : undefined,
    });
    if (!env.SUPABASE_JWT_SECRET) {
      console.warn(
        "mod ci: no SUPABASE_JWT_SECRET from the local stack; MCP caller tests will skip.",
      );
    }
    run(repoRoot, ["test:rls", ...plan.filters], env);
  } finally {
    console.log("\n$ supabase stop --no-backup");
    spawnSync("supabase", ["stop", "--no-backup"], {
      cwd: repoRoot,
      stdio: "inherit",
    });
  }
}

export interface CiOptions {
  /** `--with <slug>=<source>` overrides for required modules. */
  with?: string[];
  /** Install only; skip typecheck/lint/format/test. */
  gates?: boolean;
  /**
   * Boot a local Supabase and run the module's `tests/rls` suites (needs
   * Docker + the Supabase CLI). Off by default; module-ci.yml turns it on.
   */
  rls?: boolean;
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

  if (opts.gates !== false) runGates(repoRoot, slug);
  if (opts.rls) runRls(repoRoot, slug);
  if (opts.gates === false && !opts.rls) return;
  console.log(`\nmod ci: ${slug} installs and passes on kit ${KIT_VERSION}.`);
}

/** typecheck, the module's lint + format, and the unit tests. */
function runGates(repoRoot: string, slug: string): void {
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
}
