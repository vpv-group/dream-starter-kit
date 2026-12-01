/**
 * Keep installed modules on the app's versions of shared packages.
 *
 * A module pins its own versions (`"expo-router": "~58.0.30"`), but the app
 * can only have one: two copies of a native package break the iOS and
 * Android builds, and the root `postinstall` (sherif) refuses an install
 * where packages ask for different versions. First-party modules move with
 * the kit; a module from the registry doesn't, so the first kit release that
 * bumps a shared package would break every app that has it installed.
 *
 * So a module's dependency on a package the app itself declares (apps/*,
 * packages/*, tooling/*, the root) is rewritten to the app's spec, `catalog:`
 * included. `workspace:` links and peer dependencies are left alone.
 *
 * Two modules can also share a package the app doesn't declare (two payment
 * modules both on `@stripe/stripe-js`). Where they disagree within one major
 * version (one minor for 0.x), every module moves to the highest spec:
 * semver-compatible, so each module still gets a version it accepts. Specs
 * that differ by a major version, or that aren't a plain `^1.2.3` / `~1.2.3` /
 * `1.2.3`, are left alone for sherif to report: that needs a person.
 *
 * `mod add` / `mod update` align the fetched module before it's snapshotted as
 * its pristine base, so `mod status` and 3-way updates only see real upstream
 * changes; `mod sync` aligns every installed module. It uses Node built-ins
 * only, so it also runs before `pnpm install` after a kit update:
 *
 *   pnpm mod:align   (node tooling/mod/src/align-deps.ts)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIELDS = ["dependencies", "devDependencies"] as const;

export type Manifest = Partial<
  Record<(typeof FIELDS)[number], Record<string, string>>
>;

/** package → the one spec the app's own packages use for it. */
export function hostSpecs(manifests: Manifest[]): Map<string, string> {
  const seen = new Map<string, Set<string>>();
  for (const m of manifests) {
    for (const field of FIELDS) {
      for (const [name, spec] of Object.entries(m[field] ?? {})) {
        if (spec.startsWith("workspace:")) continue;
        const specs = seen.get(name) ?? new Set<string>();
        specs.add(spec);
        seen.set(name, specs);
      }
    }
  }
  const out = new Map<string, string>();
  // Where the app's own packages disagree there's no single answer: leave it
  // to sherif to report.
  for (const [name, specs] of seen) {
    if (specs.size === 1) out.set(name, [...specs][0] ?? "");
  }
  return out;
}

/** Rewrites `module` in place. Returns "name: from → to" per change. */
export function alignManifest(
  module: Manifest,
  host: ReadonlyMap<string, string>,
): string[] {
  const changes: string[] = [];
  for (const field of FIELDS) {
    const deps = module[field];
    if (!deps) continue;
    for (const [name, spec] of Object.entries(deps)) {
      if (spec.startsWith("workspace:")) continue;
      const want = host.get(name);
      if (want !== undefined && want !== spec) {
        deps[name] = want;
        changes.push(`${name}: ${spec} → ${want}`);
      }
    }
  }
  return changes;
}

const PLAIN = /^([\^~]?)(\d+)\.(\d+)\.(\d+)$/;
const WIDTH: Record<string, number> = { "^": 2, "~": 1, "": 0 };

/** The one spec several modules agree to move to, or undefined. */
export function highestCompatible(specs: Iterable<string>): string | undefined {
  const parsed = [];
  for (const spec of new Set(specs)) {
    const m = PLAIN.exec(spec);
    if (!m) return undefined;
    parsed.push({
      spec,
      op: m[1] ?? "",
      v: [Number(m[2]), Number(m[3]), Number(m[4])] as const,
    });
  }
  const first = parsed[0];
  if (!first) return undefined;
  const [major, minor] = first.v;
  const sameLine = parsed.every(
    (p) => p.v[0] === major && (major !== 0 || p.v[1] === minor),
  );
  if (!sameLine) return undefined;
  parsed.sort(
    (a, b) =>
      b.v[0] - a.v[0] ||
      b.v[1] - a.v[1] ||
      b.v[2] - a.v[2] ||
      (WIDTH[b.op] ?? 0) - (WIDTH[a.op] ?? 0),
  );
  return parsed[0]?.spec;
}

/**
 * package → the spec modules should share, for packages the app doesn't
 * declare (`hostNames`) and the modules disagree on.
 */
export function peerSpecs(
  modules: Manifest[],
  hostNames: ReadonlySet<string>,
): Map<string, string> {
  const seen = new Map<string, Set<string>>();
  for (const m of modules) {
    for (const field of FIELDS) {
      for (const [name, spec] of Object.entries(m[field] ?? {})) {
        if (spec.startsWith("workspace:") || hostNames.has(name)) continue;
        const specs = seen.get(name) ?? new Set<string>();
        specs.add(spec);
        seen.set(name, specs);
      }
    }
  }
  const out = new Map<string, string>();
  for (const [name, specs] of seen) {
    if (specs.size < 2) continue;
    const want = highestCompatible(specs);
    if (want !== undefined) out.set(name, want);
  }
  return out;
}

const readJson = (file: string): Manifest =>
  JSON.parse(readFileSync(file, "utf8")) as Manifest;

const subdirs = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith("."))
        .map((e) => path.join(dir, e.name))
    : [];

/** The app's own manifests: the root plus apps/*, packages/*, tooling/*. */
function readHostManifests(repoRoot: string): Manifest[] {
  return [
    path.join(repoRoot, "package.json"),
    ...["apps", "packages", "tooling"].flatMap((d) =>
      subdirs(path.join(repoRoot, d)).map((p) => path.join(p, "package.json")),
    ),
  ]
    .filter((f) => existsSync(f))
    .map(readJson);
}

export function readHostSpecs(repoRoot: string): Map<string, string> {
  return hostSpecs(readHostManifests(repoRoot));
}

/**
 * Every spec a module should be moved to: the app's own, plus the shared
 * spec for packages only modules use. `incoming` (slug → directory) are
 * modules being added or updated; each replaces the installed copy of the
 * same slug, if there is one.
 */
export function readAlignTargets(
  repoRoot: string,
  incoming: Readonly<Record<string, string>> = {},
): Map<string, string> {
  const hostManifests = readHostManifests(repoRoot);
  const host = hostSpecs(hostManifests);
  const hostNames = new Set(
    hostManifests.flatMap((m) =>
      FIELDS.flatMap((f) => Object.keys(m[f] ?? {})),
    ),
  );
  const dirs = new Map(
    subdirs(path.join(repoRoot, "modules")).map((d) => [path.basename(d), d]),
  );
  for (const [slug, dir] of Object.entries(incoming)) dirs.set(slug, dir);
  const modules = [...dirs.values()]
    .map((d) => path.join(d, "package.json"))
    .filter((f) => existsSync(f))
    .map(readJson);
  return new Map([...peerSpecs(modules, hostNames), ...host]);
}

/** Align one module directory's package.json; returns the changes made. */
export function alignModuleDir(
  dir: string,
  host: ReadonlyMap<string, string>,
): string[] {
  const file = path.join(dir, "package.json");
  if (!existsSync(file)) return [];
  const text = readFileSync(file, "utf8");
  const manifest = JSON.parse(text) as Manifest;
  const changes = alignManifest(manifest, host);
  if (changes.length > 0) {
    const indent = /^\{\n( +|\t)"/.exec(text)?.[1] ?? "  ";
    writeFileSync(file, `${JSON.stringify(manifest, null, indent)}\n`);
  }
  return changes;
}

/** Align every module under modules/. */
export function alignInstalledModules(
  repoRoot: string,
): { slug: string; changes: string[] }[] {
  const host = readAlignTargets(repoRoot);
  return subdirs(path.join(repoRoot, "modules"))
    .map((dir) => ({
      slug: path.basename(dir),
      changes: alignModuleDir(dir, host),
    }))
    .filter((r) => r.changes.length > 0);
}

export function logAlignment(
  results: { slug: string; changes: string[] }[],
): void {
  for (const r of results) {
    if (r.changes.length === 0) continue;
    console.log(
      `Aligned ${r.slug} to the app's shared versions: ${r.changes.join(", ")}`,
    );
  }
}

// `node tooling/mod/src/align-deps.ts [repoRoot]` (pnpm mod:align).
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const root = path.resolve(process.argv[2] ?? ".");
  const results = alignInstalledModules(root);
  logAlignment(results);
  if (results.length === 0)
    console.log("Modules already use the app's versions.");
}
