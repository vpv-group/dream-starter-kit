import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import semver from "semver";

import { KIT_VERSION } from "@acme/config";
import { updateWaitsFor } from "@acme/mod-kit";

import type { ModLockEntry, ModSource } from "./lock";
import type { CatalogModule } from "./registry";
import type { Source, SourcePlan } from "./source-plan";
import {
  alignInstalledModules,
  alignModuleDir,
  logAlignment,
  readAlignTargets,
} from "./align-deps";
import {
  assertMergeTreeSupport,
  checkoutModuleTree,
  commitModuleTree,
  currentBase,
  exportModuleTree,
  git,
  mergeTrees,
  modifiedFiles,
  rerootLegacyBase,
  snapshotModule,
  snapshotParent,
  writeModuleTree,
} from "./git";
import { installWorkspace } from "./install";
import {
  readRequiresFromConfig,
  readRequireVersionsFromConfig,
  resolveInstallSet,
} from "./install-set";
import { readLock, readPins, writeLock, writePins } from "./lock";
import {
  checkRequireVersions,
  loadModules,
  ModValidationError,
} from "./manifests";
import { nextVersion } from "./migrations";
import { CONFLICTS_DIR } from "./ops/resolve-generated";
import { MOD_PATHS, toAbs } from "./paths";
import {
  downloadVerified,
  fetchCatalog,
  fetchEntitlements,
  isDreamSource,
  latestCompatible,
  parseDreamSource,
  registryUrl,
  repoIdentity,
  requestDownload,
} from "./registry";
import { requireRegistryAuth, resolveRegistryAuth } from "./registry-auth";
import {
  carryPins,
  isConnectorConfig,
  payloadMigrationsToDeregister,
  planReplacements,
  readReplacesFromConfig,
} from "./replace";
import {
  fallbackRepo,
  findInCatalog,
  planAdd,
  planUpdate,
} from "./source-plan";
import { sync } from "./sync";

/**
 * Module lifecycle: add / update / remove / status / eject /
 * payload-migrate (docs/MODULES-PLAN.md §5). One implementation, two front
 * doors — developers run it via `pnpm mod`, the admin panel's GitHub Actions
 * workflow runs the same commands with --json.
 */

const SLUG_FROM_CONFIG = /slug:\s*["']([a-z][a-z0-9-]{1,30})["']/;
const VERSION_FROM_CONFIG = /version:\s*["'](\d+\.\d+\.\d+[^"']*)["']/;

/** A bare module slug (`crm`, `crm@1.2.0`) means the Dream registry. */
const BARE_SLUG = /^[a-z][a-z0-9-]{1,30}(?:@v?\d+\.\d+\.\d+(?:-[\w.-]+)?)?$/;

export function parseSource(
  arg: string,
  // `pnpm mod …` runs the CLI from tooling/mod (pnpm -F), so a relative zip
  // path resolves against INIT_CWD: the directory the user ran pnpm in.
  // Set by pnpm at run time; not a build input, so turbo needn't hash it.
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  baseDir = process.env.INIT_CWD ?? process.cwd(),
): Source {
  if (isDreamSource(arg)) return { kind: "registry", location: arg };
  if (BARE_SLUG.test(arg))
    return { kind: "registry", location: `dream:${arg}` };
  if (arg.endsWith(".zip"))
    return { kind: "zip", location: path.resolve(baseDir, arg) };
  const [url, ref] = arg.split("#");
  if (!url) throw new Error(`unparseable source "${arg}"`);
  return { kind: "github", location: url, ref };
}

/** Unzip into a temp dir, tolerating a single top-level folder in the zip. */
function unzipToTemp(zipPath: string): string {
  const tmp = mkdtempSync(path.join(tmpdir(), "mod-src-"));
  execFileSync("unzip", ["-q", zipPath, "-d", tmp]);
  const entries = readdirSync(tmp);
  return entries.length === 1 && entries[0] && !entries[0].includes(".")
    ? path.join(tmp, entries[0])
    : tmp;
}

/**
 * The newest semver tag among `tags` (`v1.2.0`, `1.2.0`; other names are
 * ignored), returned as `vX.Y.Z`. Pre-releases (`v1.3.0-rc.1`) only count
 * with `prerelease`: apps install releases, while module CI (`mod ci`) tests
 * the newest candidate so a change spanning repos can be tested before it
 * ships.
 */
export function latestTag(
  tags: string[],
  opts: { prerelease?: boolean } = {},
): string | null {
  const versions = tags
    .map((t) => (t.startsWith("v") ? t.slice(1) : t))
    .filter((t) => semver.valid(t) !== null)
    .filter((t) => opts.prerelease === true || semver.prerelease(t) === null)
    .sort(semver.compare);
  const latest = versions.at(-1);
  return latest ? `v${latest}` : null;
}

/** Options shared by `add` and the fetches it makes. */
export interface FetchOptions {
  /** Let "latest tag" pick a pre-release (module CI only). */
  prerelease?: boolean;
}

/**
 * Clone (github), unzip (zip) or download from the Dream registry
 * (registry) into a temp dir whose root is the package root.
 */
async function fetchSource(
  repoRoot: string,
  src: Source,
  opts: FetchOptions = {},
): Promise<{
  dir: string;
  commit?: string;
  ref?: string;
  /** Set for registry sources — becomes the lock's source entry. */
  registry?: Extract<ModSource, { type: "registry" }>;
}> {
  if (src.kind === "zip") return { dir: unzipToTemp(src.location) };

  if (src.kind === "registry") {
    const dreamRef = parseDreamSource(src.location);
    const registry = registryUrl();
    const grant = await requestDownload({
      registry,
      auth: await requireRegistryAuth(registry),
      slug: dreamRef.slug,
      version: src.ref ?? dreamRef.version,
      kitVersion: KIT_VERSION,
      repo: repoIdentity(repoRoot),
    });
    // The signed URL expires in minutes — download (and verify) immediately.
    const tmp = mkdtempSync(path.join(tmpdir(), "mod-dl-"));
    const zipFile = path.join(tmp, `${grant.slug}.zip`);
    await downloadVerified(grant.url, grant.sha256, zipFile);
    return {
      dir: unzipToTemp(zipFile),
      registry: {
        type: "registry",
        registry,
        slug: grant.slug,
        version: grant.version,
        sha256: grant.sha256,
      },
    };
  }

  const tmp = mkdtempSync(path.join(tmpdir(), "mod-src-"));

  let ref = src.ref;
  if (!ref) {
    // Latest semver tag (releases only, unless opts.prerelease).
    const out = execFileSync(
      "git",
      ["ls-remote", "--tags", "--refs", src.location],
      { encoding: "utf8" },
    );
    const tags = out
      .split("\n")
      .map((l) => l.split("\t")[1]?.replace("refs/tags/", "") ?? "");
    const latest = latestTag(tags, opts);
    if (!latest) throw new Error(`no semver tags found at ${src.location}`);
    ref = latest;
  }
  execFileSync(
    "git",
    ["clone", "--depth", "1", "--branch", ref, src.location, tmp],
    { stdio: "pipe" },
  );
  const commit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: tmp,
    encoding: "utf8",
  }).trim();
  rmSync(path.join(tmp, ".git"), { recursive: true, force: true });
  return { dir: tmp, commit, ref };
}

/**
 * Fetch a module source (GitHub url[#ref], .zip or dream:<slug>) into a temp
 * dir and return it. `mod ci` uses it to test a module repo by URL.
 */
export async function fetchModuleDir(
  repoRoot: string,
  sourceArg: string,
  opts: FetchOptions = {},
): Promise<string> {
  return (await fetchSource(repoRoot, parseSource(sourceArg), opts)).dir;
}

/** The registry catalog, or null when it's unreachable (fetched once). */
let catalogPromise: Promise<CatalogModule[] | null> | undefined;
function registryCatalog(): Promise<CatalogModule[] | null> {
  catalogPromise ??= fetchCatalog(registryUrl()).catch(() => null);
  return catalogPromise;
}

/**
 * Fetch the plan's primary source; if it fails and the plan has a GitHub
 * fallback, say why and fetch that instead. Returns the source actually used.
 */
async function fetchPlanned(
  repoRoot: string,
  plan: SourcePlan,
  opts: FetchOptions = {},
): Promise<{ fetched: Awaited<ReturnType<typeof fetchSource>>; used: Source }> {
  try {
    return {
      fetched: await fetchSource(repoRoot, plan.primary, opts),
      used: plan.primary,
    };
  } catch (err) {
    if (!plan.fallback) throw err;
    const why = err instanceof Error ? err.message : String(err);
    console.warn(
      `mod: ${plan.primary.location} unavailable (${why}) — falling back to ${plan.fallback.location}`,
    );
    return {
      fetched: await fetchSource(repoRoot, plan.fallback, opts),
      used: plan.fallback,
    };
  }
}

/** The lock's source entry for what was actually fetched. */
function lockSource(
  used: Source,
  fetched: Awaited<ReturnType<typeof fetchSource>>,
  repo: string | undefined,
): ModSource {
  if (fetched.registry) {
    return { ...fetched.registry, ...(repo ? { repo } : {}) };
  }
  if (used.kind === "zip") {
    return {
      type: "zip",
      sha256: sha256File(used.location),
      filename: path.basename(used.location),
    };
  }
  return {
    type: "github",
    repo: used.location,
    ref: fetched.ref ?? "",
    commit: fetched.commit ?? "",
  };
}

function readManifestBasics(dir: string): { slug: string; version: string } {
  const config = path.join(dir, "module.config.ts");
  if (!existsSync(config)) {
    throw new Error("source has no module.config.ts at its root");
  }
  const text = readFileSync(config, "utf8");
  const slug = SLUG_FROM_CONFIG.exec(text)?.[1];
  const version = VERSION_FROM_CONFIG.exec(text)?.[1];
  if (!slug || !version) {
    throw new Error("could not read slug/version from module.config.ts");
  }
  return { slug, version };
}

/**
 * `requireVersions` checked BEFORE anything is copied or merged: the installed
 * modules as they would be once `incoming` (slug → its fetched dir) lands.
 * `mod update client-portal` with crm 1.2 installed stops here, naming
 * `pnpm mod update crm` — not halfway through a merge. `sync` checks the
 * same rule again on the real manifests.
 */
function assertRequireVersions(
  repoRoot: string,
  incoming: Record<string, string>,
): void {
  const modDir = toAbs(repoRoot, MOD_PATHS.modulesDir);
  const dirs: Record<string, string> = {};
  if (existsSync(modDir)) {
    for (const e of readdirSync(modDir, { withFileTypes: true })) {
      if (e.isDirectory() && !e.name.startsWith(".")) {
        dirs[e.name] = path.join(modDir, e.name);
      }
    }
  }
  Object.assign(dirs, incoming);
  const mods = Object.values(dirs).flatMap((dir) => {
    const config = path.join(dir, "module.config.ts");
    if (!existsSync(config)) return [];
    const text = readFileSync(config, "utf8");
    const slug = SLUG_FROM_CONFIG.exec(text)?.[1];
    const version = VERSION_FROM_CONFIG.exec(text)?.[1];
    if (!slug || !version) return [];
    return [
      { slug, version, requireVersions: readRequireVersionsFromConfig(text) },
    ];
  });
  const errors = checkRequireVersions(mods);
  if (errors.length > 0) throw new ModValidationError(errors);
}

async function validateAndSync(repoRoot: string): Promise<void> {
  // Before the install: its postinstall (sherif) refuses mismatched versions.
  logAlignment(alignInstalledModules(repoRoot));
  installWorkspace(repoRoot);
  await sync(repoRoot); // loadModules inside throws on any validation error
}

/**
 * `pnpm mod add <source…>` — each source is a github-url[#vX.Y.Z],
 * path.zip, dream:<slug>[@x.y.z] or <slug>.
 *
 * Registry-first: a GitHub URL the registry lists installs from the registry
 * (falling back to the repo); `dream:<slug>` falls back to the module's
 * public repo when the registry can't serve it.
 *
 * Dependencies: any module a source `requires` that isn't installed is
 * fetched from the Dream catalog and installed in the same run, first
 * (install-set.ts). If one can't be (not in the plan, no release for this
 * kit), nothing is copied and the error names it.
 *
 * `opts` is for `mod ci` (ci.ts): it names where required modules come from
 * (`dependencySource`, instead of the registry), skips the registry lookup
 * for GitHub sources and lets "latest tag" pick a pre-release.
 */
export interface AddOptions extends FetchOptions {
  /** The source to fetch a required module from, instead of `dream:<slug>`. */
  dependencySource?: (slug: string) => string | undefined;
  /** Prefer the registry for GitHub sources it lists (default true). */
  registryFirst?: boolean;
}

export async function add(
  repoRoot: string,
  sources: string | string[],
  opts: AddOptions = {},
): Promise<{ added: string[] }> {
  const list = [...new Set(typeof sources === "string" ? [sources] : sources)];
  if (list.length === 0) throw new Error("nothing to add");

  interface Fetched {
    fetched: Awaited<ReturnType<typeof fetchSource>>;
    used: Source;
    plan: SourcePlan;
    catalog: CatalogModule[] | null;
    version: string;
    /** Installed modules it takes over (manifest `replaces`). */
    replaces: string[];
    connector: boolean;
  }
  const registryFirst = opts.registryFirst ?? true;
  const fetchOne = async (requested: string) => {
    const dep = isDreamSource(requested)
      ? opts.dependencySource?.(parseDreamSource(requested).slug)
      : undefined;
    const src = parseSource(dep ?? requested);
    const catalog =
      src.kind === "zip" || (src.kind === "github" && !registryFirst)
        ? null
        : await registryCatalog();
    const plan = planAdd(src, catalog, { registryFirst });
    const { fetched, used } = await fetchPlanned(repoRoot, plan, opts);
    const { slug, version } = readManifestBasics(fetched.dir);
    if (fetched.registry && fetched.registry.slug !== slug) {
      throw new Error(
        `the registry sent "${slug}" when "${fetched.registry.slug}" was requested — aborting`,
      );
    }
    const configText = readFileSync(
      path.join(fetched.dir, "module.config.ts"),
      "utf8",
    );
    const requires = readRequiresFromConfig(configText);
    const payload: Fetched = {
      fetched,
      used,
      plan,
      catalog,
      version,
      replaces: readReplacesFromConfig(configText),
      connector: isConnectorConfig(configText),
    };
    return { slug, requires, payload };
  };

  const set = await resolveInstallSet(list, {
    isInstalled: (slug) => existsSync(toAbs(repoRoot, `modules/${slug}`)),
    fetch: fetchOne,
  });

  // Copy every module in (dependencies first), then ONE pnpm install + sync.
  // On the app's versions of shared packages before the copy, so the
  // snapshot taken below (the pristine base) already has them.
  const host = readAlignTargets(
    repoRoot,
    Object.fromEntries(set.map((m) => [m.slug, m.payload.fetched.dir])),
  );
  for (const mod of set) {
    logAlignment([
      {
        slug: mod.slug,
        changes: alignModuleDir(mod.payload.fetched.dir, host),
      },
    ]);
  }
  assertRequireVersions(
    repoRoot,
    Object.fromEntries(set.map((m) => [m.slug, m.payload.fetched.dir])),
  );
  // Modules the new ones replace (manifest `replaces`) leave in the same
  // run, keeping their data (docs/MODULES.md → Lifecycle).
  const replacing = set.filter((m) =>
    m.payload.replaces.some((r) => existsSync(toAbs(repoRoot, `modules/${r}`))),
  );
  const replacements =
    replacing.length === 0
      ? []
      : planReplacements(
          set.map((m) => ({
            slug: m.slug,
            replaces: m.payload.replaces,
            connector: m.payload.connector,
          })),
          (await loadModules(repoRoot)).map((e) => ({
            slug: e.manifest.slug,
            requires: e.manifest.requires,
            tables: e.manifest.database.tables,
          })),
        );
  const retired =
    replacements.length === 0
      ? null
      : retireReplaced(
          repoRoot,
          replacements,
          Object.fromEntries(set.map((m) => [m.slug, m.payload.fetched.dir])),
        );

  const copied: string[] = [];
  try {
    for (const mod of set) {
      const dest = toAbs(repoRoot, `modules/${mod.slug}`);
      cpSync(mod.payload.fetched.dir, dest, { recursive: true });
      copied.push(dest);
    }
    await validateAndSync(repoRoot);
  } catch (err) {
    for (const dest of copied) rmSync(dest, { recursive: true, force: true });
    retired?.restore();
    throw err;
  }
  retired?.finish();

  const lock = readLock(repoRoot);
  for (const mod of set) {
    const { fetched, used, plan, catalog, version } = mod.payload;
    const baseCommit = snapshotModule(repoRoot, mod.slug, version);
    const entry = lock.modules[mod.slug];
    if (!entry) continue;
    entry.baseCommit = baseCommit;
    entry.installedVia = "cli";
    entry.source = lockSource(
      used,
      fetched,
      fallbackRepo(
        plan,
        undefined,
        findInCatalog(catalog, { slug: mod.slug })?.repo,
      ),
    );
  }
  writeLock(repoRoot, lock);

  const added = set.map((m) => m.slug);
  const extra = added.slice(0, -1);
  console.log(
    `\nInstalled ${set.map((m) => `${m.slug}@${m.payload.version}`).join(", ")}` +
      (extra.length > 0 && list.length === 1
        ? ` (${extra.join(", ")} ${extra.length === 1 ? "is" : "are"} required by ${added.at(-1)})`
        : "") +
      `. Next: pnpm db:reset && pnpm db:gen-types` +
      ` (and pnpm cms:gen-types if it has CMS surface), pnpm typecheck, commit.`,
  );
  return { added };
}

/**
 * Take replaced modules out before their replacements are copied in (the
 * two can't be validated together): the `--keep-data` part of `remove` — no
 * drop migration, no Payload drop scaffold. Each is tombstoned in
 * modules.lock, its migration pins are copied to its replacement's keys (the
 * same SQL never runs twice), and Payload migrations the replacement doesn't
 * ship under the same name leave the host index (sync deletes their copies;
 * the ones it ships keep resolving to its copies). `restore()` undoes it if
 * the install fails; `finish()` drops edge functions and base refs once it
 * succeeded.
 */
export function retireReplaced(
  repoRoot: string,
  replacements: { slug: string; by: string }[],
  incomingDirs: Record<string, string>,
): { restore: () => void; finish: () => void } {
  const lockFile = toAbs(repoRoot, MOD_PATHS.rootLock);
  const pinsFile = toAbs(repoRoot, MOD_PATHS.migrationPins);
  const indexFile = toAbs(
    repoRoot,
    "apps/nextjs/src/payload/migrations/index.ts",
  );
  // The apps depend on every module package: drop the replaced ones before
  // the install (sync re-adds the incoming ones), or pnpm can't resolve them.
  const appPackages = [
    "apps/nextjs/package.json",
    "apps/expo/package.json",
  ].map((rel) => toAbs(repoRoot, rel));
  const saved = [lockFile, pinsFile, indexFile, ...appPackages].map((file) => ({
    file,
    text: existsSync(file) ? readFileSync(file, "utf8") : null,
  }));
  const backup = mkdtempSync(path.join(tmpdir(), "mod-replaced-"));
  const lock = readLock(repoRoot);
  const edgeFunctions = replacements.flatMap(
    (r) => lock.modules[r.slug]?.edgeFunctions ?? [],
  );
  const payloadNames = (dir: string): string[] => {
    const migDir = path.join(dir, "src/payload/migrations");
    return existsSync(migDir)
      ? readdirSync(migDir)
          .filter((f) => f.endsWith(".ts") && f !== "index.ts")
          .map((f) => f.replace(/\.ts$/, ""))
      : [];
  };

  let pins = readPins(repoRoot);
  let index = existsSync(indexFile) ? readFileSync(indexFile, "utf8") : null;
  for (const r of replacements) {
    const dir = toAbs(repoRoot, `modules/${r.slug}`);
    pins = carryPins(pins, r.slug, r.by);
    if (index !== null) {
      const newDir = incomingDirs[r.by];
      for (const name of payloadMigrationsToDeregister(
        payloadNames(dir),
        newDir ? payloadNames(newDir) : [],
      )) {
        index = deregisterHostMigration(index, name);
      }
    }
    lock.tombstones[r.slug] = {
      removedAtVersion: lock.modules[r.slug]?.version ?? "unknown",
    };
    cpSync(dir, path.join(backup, r.slug), { recursive: true });
    rmSync(dir, { recursive: true, force: true });
    console.log(
      `Replacing ${r.slug} with ${r.by} (its data and migration history are kept).`,
    );
  }
  writePins(repoRoot, pins);
  writeLock(repoRoot, lock);
  if (index !== null) writeFileSync(indexFile, index);
  for (const file of appPackages) {
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, "utf8")) as {
      dependencies?: Record<string, string>;
    };
    let changed = false;
    for (const r of replacements) {
      const name = `@acme/mod-${r.slug}`;
      if (pkg.dependencies && name in pkg.dependencies) {
        delete pkg.dependencies[name];
        changed = true;
      }
    }
    if (changed) writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  }

  return {
    restore() {
      for (const r of replacements) {
        const dir = toAbs(repoRoot, `modules/${r.slug}`);
        rmSync(dir, { recursive: true, force: true });
        cpSync(path.join(backup, r.slug), dir, { recursive: true });
      }
      for (const { file, text } of saved) {
        if (text === null) rmSync(file, { force: true });
        else writeFileSync(file, text);
      }
      rmSync(backup, { recursive: true, force: true });
    },
    finish() {
      for (const fn of edgeFunctions) {
        rmSync(toAbs(repoRoot, `supabase/functions/${fn}`), {
          recursive: true,
          force: true,
        });
      }
      for (const r of replacements) {
        try {
          git(repoRoot, ["update-ref", "-d", `refs/mod-base/${r.slug}`]);
        } catch {
          /* no ref */
        }
      }
      rmSync(backup, { recursive: true, force: true });
    },
  };
}

// node:crypto, not `sha256sum`: macOS doesn't ship it.
function sha256File(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/**
 * The three-way-merge step of `mod update`: base = the pinned pristine
 * snapshot, ours = modules/<slug>/ as it is now (local edits included),
 * theirs = the new upstream tree at `upstreamDir`. Writes the merged tree
 * (conflict markers included) into modules/<slug>/ and advances
 * refs/mod-base/<slug>.
 *
 * `theirs` doubles as the new pristine base, so it is committed with the
 * previous base as its parent: the ref only ever moves forward (all old bases
 * stay reachable, and `git push origin 'refs/mod-base/*'` fast-forwards). On
 * any failure modules/<slug>/ is restored and the ref is left alone.
 */
export function mergeUpstream(
  repoRoot: string,
  slug: string,
  upstreamDir: string,
  version: string,
  pinnedBase: string,
): { baseCommit: string; conflicts: string[]; base: string; ours: string } {
  const base = rerootLegacyBase(repoRoot, slug, pinnedBase);
  const ours = commitModuleTree(repoRoot, slug, `ours: ${slug}`);

  const moduleDir = toAbs(repoRoot, `modules/${slug}`);
  const backup = mkdtempSync(path.join(tmpdir(), "mod-backup-"));
  cpSync(moduleDir, path.join(backup, slug), { recursive: true });
  try {
    // theirs = new upstream, staged at the same path
    rmSync(moduleDir, { recursive: true, force: true });
    cpSync(upstreamDir, moduleDir, { recursive: true });
    const theirs = commitModuleTree(
      repoRoot,
      slug,
      `mod-base: ${slug} v${version}`,
      snapshotParent(repoRoot, slug, base),
    );

    const merged = mergeTrees(repoRoot, base, ours, theirs);
    checkoutModuleTree(repoRoot, slug, merged.tree);
    git(repoRoot, ["update-ref", `refs/mod-base/${slug}`, theirs]);
    return { baseCommit: theirs, conflicts: merged.conflicts, base, ours };
  } catch (err) {
    rmSync(moduleDir, { recursive: true, force: true });
    cpSync(path.join(backup, slug), moduleDir, { recursive: true });
    throw err;
  } finally {
    rmSync(backup, { recursive: true, force: true });
  }
}

/**
 * `pnpm mod update <slug> [--to vX.Y.Z] [--from <source>] [--continue]`
 *
 * Registry-first: a module the registry lists updates from it (and its lock
 * origin moves there), falling back to its GitHub repo when the registry
 * can't serve it. `--from` forces an origin for this and later updates
 * (`--from dream:crm`, or a GitHub url to leave the registry for this
 * update). The source must serve the same
 * slug; local edits still 3-way merge.
 */
export async function update(
  repoRoot: string,
  slug: string,
  opts: {
    to?: string;
    from?: string;
    cont?: boolean;
    /**
     * module-ops.yml: on a conflict, take the release's version of the file
     * and record the app's own edit (`keepReleaseSide`) instead of leaving
     * markers, so the update still syncs and its PR builds.
     */
    keepRelease?: boolean;
  },
): Promise<void> {
  const lock = readLock(repoRoot);
  const entry = lock.modules[slug];
  if (!entry) throw new Error(`"${slug}" is not installed`);

  if (opts.cont) {
    // Conflicts were resolved by hand — finish bookkeeping. The stopped
    // update already advanced the lock to the new chained base; re-point the
    // ref at it in case a forced fetch of refs/mod-base/* moved it since.
    if (entry.baseCommit) {
      try {
        git(repoRoot, [
          "update-ref",
          `refs/mod-base/${slug}`,
          entry.baseCommit,
        ]);
      } catch {
        console.warn(
          `warning: lock baseCommit ${entry.baseCommit} for "${slug}" is not in this clone; refs/mod-base/${slug} left as is.`,
        );
      }
    }
    await validateAndSync(repoRoot);
    console.log(`Update of ${slug} completed.`);
    return;
  }

  let plan: SourcePlan | null;
  let catalog: CatalogModule[] | null = null;
  if (opts.from) {
    const src = parseSource(opts.from);
    if (src.kind === "zip") {
      throw new Error(
        `--from takes a GitHub url or dream:<slug> — a zip has no later versions to update from`,
      );
    }
    // --to wins over a version embedded in the source (url#vX / dream:x@y).
    if (opts.to) src.ref = opts.to;
    if (src.kind === "registry") src.ref = src.ref?.replace(/^v/, "");
    plan = { primary: src }; // explicit: no fallback
  } else {
    if (typeof entry.source === "object" && entry.source.type !== "zip") {
      catalog = await registryCatalog();
    }
    plan = planUpdate(slug, entry.source, catalog, {
      registryFirst: true,
      to: opts.to,
    });
  }
  if (!plan) {
    throw new Error(
      `"${slug}" has a ${typeof entry.source === "string" ? entry.source : entry.source.type} origin — update it with --from <github-url|dream:${slug}>`,
    );
  }
  assertMergeTreeSupport(); // before fetching or touching modules/<slug>/

  const { fetched, used } = await fetchPlanned(repoRoot, plan);
  const { slug: fetchedSlug, version: newVersion } = readManifestBasics(
    fetched.dir,
  );
  if (fetchedSlug !== slug) {
    throw new Error(
      `the source serves "${fetchedSlug}", not "${slug}" — aborting the update`,
    );
  }

  assertRequireVersions(repoRoot, { [slug]: fetched.dir });

  const pinnedBase = entry.baseCommit ?? currentBase(repoRoot, slug);
  if (!pinnedBase) {
    throw new Error(
      `no pristine base for "${slug}" — refs/mod-base/${slug} is missing and the lock has no baseCommit`,
    );
  }

  // Upstream on the app's versions too, so the 3-way merge (and the new
  // pristine base) only carry the module's real changes.
  logAlignment([
    {
      slug,
      changes: alignModuleDir(
        fetched.dir,
        readAlignTargets(repoRoot, { [slug]: fetched.dir }),
      ),
    },
  ]);
  const merged = mergeUpstream(
    repoRoot,
    slug,
    fetched.dir,
    newVersion,
    pinnedBase,
  );
  // The new pristine base is the upstream tree regardless of merge outcome,
  // so the lock is final here even when conflicts stop the update: `--continue`
  // only re-validates and syncs once the markers are resolved.
  entry.baseCommit = merged.baseCommit;
  entry.version = newVersion;
  entry.source = lockSource(
    used,
    fetched,
    fallbackRepo(plan, entry.source, findInCatalog(catalog, { slug })?.repo),
  );
  writeLock(repoRoot, lock);

  if (merged.conflicts.length > 0 && opts.keepRelease) {
    keepReleaseSide(repoRoot, merged.conflicts, {
      base: merged.base,
      ours: merged.ours,
      theirs: merged.baseCommit,
    });
    await validateAndSync(repoRoot);
    console.log(
      `\nKept the release's version of:\n  - ${merged.conflicts.join("\n  - ")}\n` +
        `Your app's own changes to them are in ${CONFLICTS_DIR}/ (*.app.patch).`,
    );
    console.log(`Updated ${slug} to ${newVersion}.`);
    return;
  }

  if (merged.conflicts.length > 0) {
    console.error(
      `\nMerge conflicts in:\n  - ${merged.conflicts.join("\n  - ")}\n` +
        `Resolve the markers, then run: pnpm mod update ${slug} --continue`,
    );
    process.exitCode = 1;
    return;
  }

  await validateAndSync(repoRoot);
  console.log(`Updated ${slug} to ${newVersion}.`);
}

/**
 * A module update's conflicts, without markers: each conflicted file takes
 * the release's version (the module's files must match the version in
 * modules.lock), and the app's own edit to it (pristine base → the app's
 * copy) is saved as `<file>.app.patch` under CONFLICTS_DIR for whoever
 * finishes the update to re-apply.
 */
export function keepReleaseSide(
  repoRoot: string,
  files: string[],
  commits: { base: string; ours: string; theirs: string },
): void {
  for (const file of files) {
    const record = path.join(repoRoot, CONFLICTS_DIR, `${file}.app.patch`);
    mkdirSync(path.dirname(record), { recursive: true });
    writeFileSync(
      record,
      execFileSync(
        "git",
        ["-C", repoRoot, "diff", commits.base, commits.ours, "--", file],
        { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
      ),
    );
    let release: Buffer | null;
    try {
      release = execFileSync(
        "git",
        ["-C", repoRoot, "show", `${commits.theirs}:${file}`],
        { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 },
      );
    } catch {
      release = null; // the release deletes it
    }
    const abs = path.join(repoRoot, file);
    if (release === null) rmSync(abs, { force: true });
    else {
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, release);
    }
  }
}

/** `pnpm mod remove <slug> [--keep-data]` */
export async function remove(
  repoRoot: string,
  slug: string,
  opts: { keepData?: boolean },
): Promise<void> {
  const mods = await loadModules(repoRoot);
  const target = mods.find((e) => e.manifest.slug === slug);
  if (!target) throw new Error(`"${slug}" is not installed`);

  const dependents = mods.filter((e) => e.manifest.requires.includes(slug));
  if (dependents.length > 0) {
    throw new Error(
      `cannot remove "${slug}": required by ${dependents
        .map((d) => d.manifest.slug)
        .join(", ")} — remove those first`,
    );
  }

  // 1. Host drop migration (data teardown) unless --keep-data.
  if (!opts.keepData && target.manifest.database.tables.length > 0) {
    const dropFile = path.join(target.dir, "supabase/drop.sql");
    const dropSql = existsSync(dropFile)
      ? readFileSync(dropFile, "utf8")
      : target.manifest.database.tables
          .map((t) => `drop table if exists public.${t} cascade;`)
          .join("\n") + "\n";
    const hostDir = toAbs(repoRoot, MOD_PATHS.supabaseMigrationsDir);
    const taken = new Set(
      readdirSync(hostDir)
        .filter((f) => f.endsWith(".sql"))
        .map((f) => f.slice(0, 14)),
    );
    const pins = readPins(repoRoot);
    for (const pin of Object.values(pins.pins)) taken.add(pin.version);
    const version = nextVersion(taken, new Date());
    writeFileSync(
      path.join(hostDir, `${version}_drop_mod_${slug.replace(/-/g, "_")}.sql`),
      `-- Teardown for the removed "${slug}" module (pnpm mod remove).\n` +
        `-- dream:contract removes the module's tables (removal PRs never auto-merge)\n${dropSql}`,
    );
  }

  // 2. CMS drop scaffold (best-effort) into the CORE migrations dir — the
  //    module package is about to vanish.
  const cms = target.manifest.cms;
  const cmsSlugs = [
    ...cms.collections,
    ...cms.globals,
    ...(cms.hasSettings ? [`mod-${slug}-settings`] : []),
  ];
  if (!opts.keepData && cmsSlugs.length > 0) {
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace("T", "_")
      .slice(0, 15);
    const name = `${stamp}_drop_mod_${slug.replace(/-/g, "_")}`;
    const drops = cmsSlugs
      .flatMap((s) => {
        const snake = s.replace(/-/g, "_");
        return [snake, `${snake}_rels`, `_${snake}_v`, `_${snake}_v_rels`];
      })
      .map((t) => `  DROP TABLE IF EXISTS "cms"."${t}" CASCADE;`)
      .join("\n");
    const dir = toAbs(repoRoot, "apps/nextjs/src/payload/migrations");
    // The module's own Payload migrations are generated copies in the host
    // dir; `sync` below deletes them, so the index must stop importing them
    // (their rows stay in the ledger — harmless).
    const modMigDir = path.join(target.dir, "src/payload/migrations");
    const owned = existsSync(modMigDir)
      ? readdirSync(modMigDir)
          .filter((f) => f.endsWith(".ts") && f !== "index.ts")
          .map((f) => f.replace(/\.ts$/, ""))
      : [];
    const ownedIndex = path.join(dir, "index.ts");
    let ownedIdx = readFileSync(ownedIndex, "utf8");
    for (const m of owned) ownedIdx = deregisterHostMigration(ownedIdx, m);
    writeFileSync(ownedIndex, ownedIdx);
    writeFileSync(
      path.join(dir, `${name}.ts`),
      `import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

// Best-effort teardown for the removed "${slug}" module's cms tables
// (pnpm mod remove). VERIFY the table list — array/child tables may differ.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql\`
  -- dream:contract removes the module's cms tables (removal PRs never auto-merge)
${drops}
  \`);
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Irreversible — restore from a backup if needed.
}
`,
    );
    const indexFile = path.join(dir, "index.ts");
    const idx = readFileSync(indexFile, "utf8");
    writeFileSync(
      indexFile,
      idx
        .replace(
          /^export const migrations = \[/m,
          `import * as migration_${name} from "./${name}";\n\nexport const migrations = [`,
        )
        .replace(
          /\];\s*$/,
          `  {\n    up: migration_${name}.up,\n    down: migration_${name}.down,\n    name: "${name}",\n  },\n];\n`,
        ),
    );
  }

  // 3. Remove copied edge functions, the vendored dir, and the base ref;
  //    tombstone the lock (version pins are never reused).
  const lock = readLock(repoRoot);
  for (const fn of lock.modules[slug]?.edgeFunctions ?? []) {
    rmSync(toAbs(repoRoot, `supabase/functions/${fn}`), {
      recursive: true,
      force: true,
    });
  }
  rmSync(target.dir, { recursive: true, force: true });
  try {
    git(repoRoot, ["update-ref", "-d", `refs/mod-base/${slug}`]);
  } catch {
    /* no ref */
  }
  const removedVersion = lock.modules[slug]?.version ?? "unknown";
  lock.tombstones[slug] = { removedAtVersion: removedVersion };
  writeLock(repoRoot, lock);

  // 4. Regenerate everything (drops the registries/stubs/lock entry).
  await sync(repoRoot);
  console.log(
    `Removed ${slug}${opts.keepData ? " (data kept — tables orphaned but harmless)" : ""}. ` +
      `Run pnpm db:reset locally; review the generated drop migration(s) before deploying.`,
  );
}

/**
 * Registry modules' upstream state: one entitlements + catalog fetch per
 * distinct registry. Entitlement/network problems become calm license
 * states (updates simply pause) — status never crashes on them.
 */
type LicenseState = "active" | "inactive" | "no-key" | "unknown";

async function registryStates(
  modules: Record<string, ModLockEntry>,
): Promise<Map<string, { latest: string | null; license: LicenseState }>> {
  const states = new Map<
    string,
    { latest: string | null; license: LicenseState }
  >();
  const byRegistry = new Map<
    string,
    { slug: string; source: Extract<ModSource, { type: "registry" }> }[]
  >();
  for (const [slug, entry] of Object.entries(modules)) {
    if (typeof entry.source !== "object" || entry.source.type !== "registry") {
      continue;
    }
    const list = byRegistry.get(entry.source.registry) ?? [];
    list.push({ slug, source: entry.source });
    byRegistry.set(entry.source.registry, list);
  }

  for (const [registry, mods] of byRegistry) {
    // The workflow's OIDC sign-in or DREAM_TOKEN (registry-auth.ts).
    const auth = await resolveRegistryAuth(registry).catch(() => null);
    let license: LicenseState = auth ? "active" : "no-key";
    let entitled: Set<string> | null = null;
    if (auth) {
      const ent = await fetchEntitlements({ registry, auth });
      if (ent.status === "active") {
        entitled = new Set(ent.entitlements.map((e) => e.slug));
      } else if (ent.status === "inactive") {
        license = "inactive";
      } else {
        license = "unknown"; // network problem — report nothing, quietly
      }
    }
    const catalog = new Map<string, CatalogModule>();
    if (license === "active") {
      try {
        for (const mod of await fetchCatalog(registry)) {
          catalog.set(mod.slug, mod);
        }
      } catch {
        // catalog unreachable — no update info, still report license state
      }
    }
    for (const mod of mods) {
      const perModule: LicenseState =
        license === "active" && entitled && !entitled.has(mod.source.slug)
          ? "inactive"
          : license;
      states.set(mod.slug, {
        latest:
          perModule === "active"
            ? latestCompatible(catalog.get(mod.source.slug))
            : null,
        license: perModule,
      });
    }
  }
  return states;
}

const LICENSE_NOTES: Partial<Record<LicenseState, string>> = {
  inactive: "license inactive — updates paused",
  "no-key": "not signed in to Dream (DREAM_TOKEN) — updates paused",
};

/** `pnpm mod list` / `pnpm mod status [--json]` */
/** One `mod status` row (`--json` prints these). */
export interface StatusRow {
  slug: string;
  version: string;
  source: string;
  pinned: boolean;
  modifiedFiles: number;
  latest: string | null;
  license?: LicenseState;
  updateAvailable: boolean;
  /**
   * Outdated modules this one requires: its update waits for theirs
   * (`updateWaitsFor`; docs/MODULES.md → Updating modules in order).
   */
  waitsFor: string[];
}

export async function status(
  repoRoot: string,
  opts: { json?: boolean; checkUpstream?: boolean },
): Promise<void> {
  const rows = await statusRows(repoRoot, opts);
  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  for (const r of rows) {
    const note = r.license ? LICENSE_NOTES[r.license] : undefined;
    console.log(
      `${r.slug}@${r.version} [${r.source}]` +
        (r.pinned ? " pinned" : "") +
        (r.modifiedFiles > 0 ? ` modified(${r.modifiedFiles})` : "") +
        (r.updateAvailable ? ` → ${r.latest} available` : "") +
        (r.waitsFor.length > 0
          ? ` (after the ${r.waitsFor.join(", ")} update)`
          : "") +
        (note ? ` — ${note}` : ""),
    );
  }
}

export async function statusRows(
  repoRoot: string,
  opts: { checkUpstream?: boolean },
): Promise<StatusRow[]> {
  const lock = readLock(repoRoot);
  // Registry-first: a GitHub-origin module the registry lists is checked
  // there (its next `update` moves it to the registry) — no ls-remote, so a
  // private repo needs no token access. Falls back to ls-remote below when
  // the registry has nothing for it.
  const viaRegistry = new Set<string>();
  const upstreamSources: Record<string, ModLockEntry> = { ...lock.modules };
  if (opts.checkUpstream) {
    const catalog = await registryCatalog();
    for (const [slug, entry] of Object.entries(lock.modules)) {
      if (typeof entry.source !== "object" || entry.source.type !== "github") {
        continue;
      }
      const listed = findInCatalog(catalog, {
        slug,
        repo: entry.source.repo,
      });
      if (!listed) continue;
      viaRegistry.add(slug);
      upstreamSources[slug] = {
        ...entry,
        source: {
          type: "registry",
          registry: registryUrl(),
          slug: listed.slug,
          version: entry.version,
          sha256: "",
        },
      };
    }
  }
  const registry = opts.checkUpstream
    ? await registryStates(upstreamSources)
    : new Map<string, { latest: string | null; license: LicenseState }>();

  const rows = Object.entries(lock.modules).map(([slug, entry]) => {
    const modified = entry.baseCommit
      ? modifiedFiles(
          repoRoot,
          slug,
          rerootLegacyBase(repoRoot, slug, entry.baseCommit),
        )
      : [];
    let latest: string | null = null;
    let license: LicenseState | undefined;
    const regState = registry.get(slug);
    if (regState) {
      latest = regState.latest;
      // A GitHub-origin module isn't licensed through the registry — don't
      // report a license state for it.
      if (!viaRegistry.has(slug)) license = regState.license;
    }
    if (
      opts.checkUpstream &&
      latest === null &&
      typeof entry.source === "object" &&
      entry.source.type === "github"
    ) {
      try {
        const out = execFileSync(
          "git",
          ["ls-remote", "--tags", "--refs", entry.source.repo],
          { encoding: "utf8" },
        );
        // Releases only: a module's release candidate isn't an update.
        latest =
          latestTag(
            out
              .split("\n")
              .map((l) => l.split("\t")[1]?.replace("refs/tags/", "") ?? ""),
          )?.slice(1) ?? null;
      } catch {
        latest = null;
      }
    }
    return {
      slug,
      version: entry.version,
      source:
        typeof entry.source === "string" ? entry.source : entry.source.type,
      pinned: entry.pinned ?? false,
      modifiedFiles: modified.length,
      latest,
      ...(license ? { license } : {}),
      updateAvailable:
        latest !== null && semver.gt(latest, entry.version) && !entry.pinned,
    };
  });

  // Dependencies update first (docs/MODULES.md → Updating modules in
  // order): a module whose required module has its own update waits for it.
  // `pnpm mod ops queue` (ops/queue.ts) starts the rest as these merge.
  const waits = updateWaitsFor(
    new Set(rows.filter((r) => r.updateAvailable).map((r) => r.slug)),
    (slug) => {
      const config = toAbs(repoRoot, `modules/${slug}/module.config.ts`);
      return existsSync(config)
        ? readRequiresFromConfig(readFileSync(config, "utf8"))
        : undefined;
    },
  );
  return rows.map((r) => ({
    ...r,
    waitsFor: waits.get(r.slug) ?? [],
  }));
}

/** `pnpm mod payload-migrate <slug> <desc>` — §3.2's one-command wrapper. */
// eslint-disable-next-line @typescript-eslint/require-await
export async function payloadMigrate(
  repoRoot: string,
  slug: string,
  desc: string,
): Promise<void> {
  const name = `mod_${slug.replace(/-/g, "_")}_${desc}`;
  execFileSync("pnpm", ["cms:migrate:create", name], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  const hostDir = toAbs(repoRoot, "apps/nextjs/src/payload/migrations");
  const created = readdirSync(hostDir)
    .filter((f) => f.endsWith(`_${name}.ts`))
    .sort()
    .at(-1);
  if (!created) throw new Error("migrate:create produced no migration");
  const migName = created.replace(/\.ts$/, "");

  // Relocate the .ts into the module (the .json snapshot stays in the host
  // dir for schema-diff continuity) and deregister it from the core index.
  const modMigDir = toAbs(repoRoot, `modules/${slug}/src/payload/migrations`);
  mkdirSync(modMigDir, { recursive: true });
  cpSync(path.join(hostDir, created), path.join(modMigDir, created));
  rmSync(path.join(hostDir, created));
  const indexFile = path.join(hostDir, "index.ts");
  writeFileSync(
    indexFile,
    deregisterHostMigration(readFileSync(indexFile, "utf8"), migName),
  );

  // The migration imports @payloadcms/db-postgres, so the module must depend
  // on it: without it `pnpm db:reset` (cms:migrate) can't resolve the import.
  const pkgFile = toAbs(repoRoot, `modules/${slug}/package.json`);
  const updated = ensureDevDependency(
    readFileSync(pkgFile, "utf8"),
    PAYLOAD_MIGRATION_DEP,
    "catalog:",
  );
  if (updated !== null) {
    writeFileSync(pkgFile, updated);
    console.log(
      `Added ${PAYLOAD_MIGRATION_DEP} to modules/${slug} devDependencies.`,
    );
    installWorkspace(repoRoot);
  }

  console.log(
    `Created modules/${slug}/src/payload/migrations/${created}.\n` +
      `Export it from the module's ./payload \`migrations\` array, set ` +
      `cms.hasMigrations: true in its manifest, then run pnpm mod sync.`,
  );
}

/** The package every generated Payload migration imports (`sql`, arg types). */
export const PAYLOAD_MIGRATION_DEP = "@payloadcms/db-postgres";

/**
 * A package.json text with `name` added to devDependencies (sorted, same
 * indentation), or null when it is already a dependency of any kind.
 */
export function ensureDevDependency(
  manifestText: string,
  name: string,
  spec: string,
): string | null {
  const manifest = JSON.parse(manifestText) as Record<
    string,
    Record<string, string> | undefined
  >;
  const fields = [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ];
  if (fields.some((f) => manifest[f]?.[name] !== undefined)) return null;
  manifest.devDependencies = Object.fromEntries(
    Object.entries({ ...manifest.devDependencies, [name]: spec }).sort(
      ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0),
    ),
  );
  const indent = /^\{\n( +|\t)"/.exec(manifestText)?.[1] ?? "  ";
  return `${JSON.stringify(manifest, null, indent)}\n`;
}

/** What an ejected module repo never commits (merged into its .gitignore). */
export const EJECT_GITIGNORE = [
  "node_modules/",
  ".turbo/",
  ".cache/",
  ".vite/",
  "coverage/",
  "*.tsbuildinfo",
];

/** Add the EJECT_GITIGNORE entries a module's own .gitignore lacks. */
/**
 * Drop one migration's import + array entry from the host Payload migrations
 * index (either quote style, trailing comma optional). Used when a migration
 * moves into a module (payload-migrate) and when its module is removed —
 * `mod sync` deletes the generated copy, so the index must stop importing it.
 */
export function deregisterHostMigration(
  indexText: string,
  name: string,
): string {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return indexText
    .replace(
      new RegExp(
        `^import \\* as migration_${esc} from ['"]\\./${esc}['"];\\n`,
        "m",
      ),
      "",
    )
    .replace(
      new RegExp(
        `^\\s*\\{\\s*\\n\\s*up: migration_${esc}\\.up,\\s*\\n\\s*down: migration_${esc}\\.down,\\s*\\n\\s*name: ['"]${esc}['"],?\\s*\\n\\s*\\},?\\n`,
        "m",
      ),
      "",
    );
}

export function ensureEjectGitignore(dir: string): void {
  const file = path.join(dir, ".gitignore");
  const current = existsSync(file) ? readFileSync(file, "utf8") : "";
  const have = new Set(current.split("\n").map((l) => l.trim()));
  const missing = EJECT_GITIGNORE.filter((entry) => !have.has(entry));
  if (missing.length === 0) return;
  const sep = current === "" || current.endsWith("\n") ? "" : "\n";
  writeFileSync(file, `${current}${sep}${missing.join("\n")}\n`);
}

/**
 * The module repo eject pushes, built in a temp dir: the module's files as
 * git sees them (tracked + untracked-but-not-ignored — never node_modules/,
 * .cache/ or other build output), the module CI template and a .gitignore,
 * committed on `main` and tagged v<version>. Removes the dir on failure.
 */
function prepareEjectRepo(
  repoRoot: string,
  slug: string,
  version: string,
): string {
  const tmp = mkdtempSync(path.join(tmpdir(), "mod-eject-"));
  try {
    exportModuleTree(repoRoot, slug, writeModuleTree(repoRoot, slug), tmp);
    // Drop in the template module CI (validates tag/version match, then
    // installs the module into a fresh kit clone and runs the full gates).
    const ciTemplate = toAbs(repoRoot, "tooling/mod/templates/module-ci.yml");
    if (existsSync(ciTemplate)) {
      cpSync(ciTemplate, path.join(tmp, ".github/workflows/ci.yml"));
    }
    ensureEjectGitignore(tmp);
    const run = (args: string[]) =>
      execFileSync("git", args, { cwd: tmp, stdio: "pipe", encoding: "utf8" });
    run(["init", "-b", "main"]);
    run(["add", "-A"]);
    run(["commit", "-m", `${slug} v${version}`]);
    run(["tag", `v${version}`]);
    return tmp;
  } catch (err) {
    rmSync(tmp, { recursive: true, force: true });
    throw err;
  }
}

/**
 * `pnpm mod eject <slug> --repo <url> [--resume <dir>]` — publish to its own
 * repo, then pin the lock to it (source + a fresh pristine base).
 *
 * When the push fails the prepared repo is kept and the lock is left alone;
 * the error names the dir, and `--resume <dir>` pushes that same repo and
 * finishes the eject (re-running without it would build a new root commit the
 * remote then rejects).
 */
// eslint-disable-next-line @typescript-eslint/require-await
export async function eject(
  repoRoot: string,
  slug: string,
  repoUrl: string,
  opts: { resume?: string } = {},
): Promise<void> {
  const lock = readLock(repoRoot);
  const entry = lock.modules[slug];
  if (!entry) throw new Error(`"${slug}" is not installed`);
  const tag = `v${entry.version}`;

  let tmp: string;
  if (opts.resume) {
    tmp = path.resolve(opts.resume);
    if (!existsSync(path.join(tmp, ".git"))) {
      throw new Error(
        `${tmp} is not the repo an earlier eject prepared (no .git) — ` +
          `run \`pnpm mod eject ${slug} --repo ${repoUrl}\` without --resume`,
      );
    }
  } else {
    tmp = prepareEjectRepo(repoRoot, slug, entry.version);
  }
  const run = (args: string[]) =>
    execFileSync("git", args, { cwd: tmp, stdio: "pipe", encoding: "utf8" });
  try {
    run(["rev-parse", "--verify", "--quiet", `refs/tags/${tag}`]);
  } catch {
    throw new Error(
      `${tmp} has no ${tag} tag — it was prepared for another version of ` +
        `${slug}; run \`pnpm mod eject ${slug} --repo ${repoUrl}\` without --resume`,
    );
  }
  const commit = run(["rev-parse", "HEAD"]).trim();

  try {
    const remotes = run(["remote"]).split("\n");
    run(
      remotes.includes("origin")
        ? ["remote", "set-url", "origin", repoUrl]
        : ["remote", "add", "origin", repoUrl],
    );
    run(["push", "-u", "origin", "main", `refs/tags/${tag}`]);
  } catch (err) {
    const stderr = (err as { stderr?: string | Buffer }).stderr
      ?.toString()
      .trim();
    throw new Error(
      [
        `pushing ${slug} to ${repoUrl} failed` +
          (stderr ? `:\n${stderr.replace(/^/gm, "  ")}` : "."),
        "",
        `The module repo is ready at ${tmp}`,
        `(commit ${commit.slice(0, 12)} on main, tag ${tag}); modules.lock was not changed.`,
        "Remaining steps:",
        `  1. Fix the cause: the repo must exist, be empty, and accept your push.`,
        `  2. pnpm mod eject ${slug} --repo ${repoUrl} --resume ${tmp}`,
        `     (pushes main + ${tag} from that dir, pins modules.lock to the new`,
        `     repo, then deletes the dir)`,
      ].join("\n"),
      { cause: err },
    );
  }
  rmSync(tmp, { recursive: true, force: true });

  entry.source = {
    type: "github",
    repo: repoUrl,
    ref: tag,
    commit,
  };
  entry.baseCommit = snapshotModule(repoRoot, slug, entry.version);
  writeLock(repoRoot, lock);
  console.log(`Ejected ${slug} to ${repoUrl} (tag ${tag}).`);
}
