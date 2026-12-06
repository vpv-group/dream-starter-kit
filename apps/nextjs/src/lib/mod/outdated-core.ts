import semver from "semver";

import { updateWaitsFor } from "@acme/mod-kit";

import type { OpsPr } from "./ops-core";

/**
 * What the "Updates available" banner at the top of /admin shows (pure: no
 * env, no I/O, unit tested in outdated-core.test.ts). The route
 * (/api/modules/outdated) gathers the inputs; module-ops.yml still does the
 * real work, so this only decides what to OFFER:
 *
 * - the kit, when its newest published release is newer than KIT_VERSION;
 * - each module installed from GitHub or the Dream registry (the latter only
 *   while this site's license covers it) whose catalog `latest` is newer
 *   than the installed version. Bundled (`local`) modules ship with the kit,
 *   and pinned ones stay where the owner pinned them.
 *
 * Paused slugs ("I'll update it myself", `kit` for the kit) and skipped
 * versions (`<slug>@<version>`) from /admin → Updates are left out. A module
 * whose latest release needs a newer kit (`kitCompat`) is still listed when
 * the newest kit satisfies it, marked `needsKit`: it can update once the kit
 * update has merged. One the newest kit can't run either is left out.
 *
 * Dependencies first: a module whose required module (manifest `requires`)
 * has its own update lists it in `waitsFor`. "Update all" is ONE `queue`
 * run (`updateOps`): it starts the kit and the modules that can go now, and
 * module-ops.yml starts each waiting one when what it waits for merges
 * (tooling/mod/src/ops/queue.ts).
 */

export interface OutdatedInput {
  kit: {
    /** KIT_VERSION. */
    current: string;
    /** Newest published kit release (`vX.Y.Z` or `X.Y.Z`), if known. */
    latest: string | null;
  };
  installed: {
    slug: string;
    name: string;
    version: string;
    /** Manifest `requires`. */
    requires?: string[];
  }[];
  lock: Record<string, { version: string; source: unknown; pinned?: boolean }>;
  catalog: { slug: string; latest?: string; kitCompat?: string }[];
  /** Registry modules this site's license covers. */
  entitled: ReadonlySet<string>;
  settings: { paused: string[]; skipped: string[] };
  /** Open update PRs (ops-core toOpsPrs). */
  prs: OpsPr[];
  /** Recent module-ops.yml runs. */
  runs: { status: string }[];
}

export interface PendingPr {
  number: number;
  url: string;
}

export interface OutdatedKit {
  from: string;
  to: string;
  /** An update PR is already open for it. */
  pr: PendingPr | null;
}

export interface OutdatedModule {
  slug: string;
  name: string;
  from: string;
  to: string;
  pr: PendingPr | null;
  /** Its latest release needs the kit update first. */
  needsKit: boolean;
  /**
   * Names of required modules with an update of their own: this one starts
   * after they merge (no PR of its own yet).
   */
  waitsFor: string[];
}

export interface OutdatedState {
  kit: OutdatedKit | null;
  modules: OutdatedModule[];
  /** A module-ops run is queued or running right now. */
  running: boolean;
}

/** "v2.6.0" → "2.6.0"; null for anything that isn't a version. */
export function cleanVersion(v: string | null | undefined): string | null {
  return v ? semver.valid(semver.clean(v) ?? v) : null;
}

/** The lock's `source` field ("local", "github", "registry", or an object). */
export function sourceOf(source: unknown): string {
  if (typeof source === "string") return source;
  if (source && typeof source === "object" && "type" in source) {
    return String(source.type);
  }
  return "unknown";
}

function satisfies(version: string | null, range: string | undefined) {
  if (!range) return true;
  if (!version) return false;
  try {
    return semver.satisfies(version, range);
  } catch {
    return false;
  }
}

function prFor(prs: OpsPr[], match: (pr: OpsPr) => boolean): PendingPr | null {
  const pr = prs.find(match);
  return pr ? { number: pr.number, url: pr.url } : null;
}

export function planOutdated(input: OutdatedInput): OutdatedState {
  const { settings, prs } = input;
  const paused = new Set(settings.paused);
  const skipped = new Set(settings.skipped);
  const isSkipped = (slug: string, version: string) =>
    skipped.has(`${slug}@${version}`) || skipped.has(`${slug}@v${version}`);

  const current = cleanVersion(input.kit.current);
  const latestKit = cleanVersion(input.kit.latest);
  const kit: OutdatedKit | null =
    current &&
    latestKit &&
    semver.gt(latestKit, current) &&
    !paused.has("kit") &&
    !isSkipped("kit", latestKit)
      ? {
          from: current,
          to: latestKit,
          pr: prFor(prs, (pr) => pr.kind === "kit"),
        }
      : null;

  const catalog = new Map(input.catalog.map((e) => [e.slug, e]));
  const modules: OutdatedModule[] = [];
  for (const mod of input.installed) {
    const entry = input.lock[mod.slug];
    if (!entry || entry.pinned || paused.has(mod.slug)) continue;
    const source = sourceOf(entry.source);
    const updatable =
      source === "github" ||
      (source === "registry" && input.entitled.has(mod.slug));
    if (!updatable) continue;

    const listed = catalog.get(mod.slug);
    const from = cleanVersion(mod.version);
    const to = cleanVersion(listed?.latest);
    if (!from || !to || !semver.gt(to, from) || isSkipped(mod.slug, to)) {
      continue;
    }
    const runsNow = satisfies(current, listed?.kitCompat);
    // Needs a kit this site can't get yet: nothing to offer.
    if (!runsNow && !(kit && satisfies(kit.to, listed?.kitCompat))) continue;

    modules.push({
      slug: mod.slug,
      name: mod.name,
      from,
      to,
      pr: prFor(prs, (pr) => pr.kind === "module" && pr.slug === mod.slug),
      needsKit: !runsNow,
      waitsFor: [],
    });
  }
  const installed = new Map(input.installed.map((m) => [m.slug, m]));
  const waits = updateWaitsFor(
    new Set(modules.map((m) => m.slug)),
    (slug) => installed.get(slug)?.requires,
  );
  for (const mod of modules) {
    // Once its own PR is open it no longer waits on anything here.
    if (mod.pr) continue;
    mod.waitsFor = (waits.get(mod.slug) ?? []).map(
      (dep) => installed.get(dep)?.name ?? dep,
    );
  }
  // Dependencies first, then by name.
  const rank = (m: OutdatedModule) =>
    (m.needsKit ? 1 : 0) + (m.waitsFor.length > 0 ? 1 : 0);
  modules.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

  return {
    kit,
    modules,
    running: input.runs.some((r) => r.status !== "completed"),
  };
}

/**
 * What "Update all" sends: one `queue` run naming everything without an
 * update PR yet (`kit` for the kit). module-ops.yml starts them in
 * dependency order and the waiting ones as their dependencies merge, so
 * nothing needs a second click.
 */
export interface UpdateOp {
  op: "queue";
  then: string[];
}

export function updateOps(state: OutdatedState): UpdateOp[] {
  const then = [
    ...(state.kit && !state.kit.pr ? ["kit"] : []),
    ...state.modules.filter((m) => !m.pr).map((m) => m.slug),
  ];
  return then.length > 0 ? [{ op: "queue", then }] : [];
}

/** How many things can be updated: the kit (0 or 1) plus modules. */
export function outdatedCount(state: OutdatedState): number {
  return (state.kit ? 1 : 0) + state.modules.length;
}

/** "Kit 2.7.3 and AI Chat 1.5.0", for a one-line summary. */
export function outdatedSummary(state: OutdatedState): string {
  const names = [
    ...(state.kit ? [`Kit ${state.kit.to}`] : []),
    ...state.modules.map((m) => `${m.name} ${m.to}`),
  ];
  if (names.length <= 1) return names[0] ?? "";
  if (names.length > 3) {
    return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  }
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
