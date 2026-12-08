import type { MigrationPins } from "./lock";

/**
 * Module replacement (manifest `replaces`, kit ≥ 2.21; docs/MODULES.md →
 * Lifecycle). `pnpm mod add` of a module that replaces an installed one
 * removes the old one the `--keep-data` way and hands its migration pins to
 * the new one, which ships the same SQL. Pure helpers, unit tested in
 * replace.test.ts; `add` (lifecycle.ts) does the file work.
 */

/** `replaces: ["a", "b"]` in a module.config.ts, read without importing it. */
const REPLACES_FROM_CONFIG = /\breplaces:\s*\[([^\]]*)\]/;

export function readReplacesFromConfig(configText: string): string[] {
  const list = REPLACES_FROM_CONFIG.exec(configText)?.[1];
  if (!list) return [];
  return [...list.matchAll(/["']([a-z][a-z0-9-]*)["']/g)]
    .map((m) => m[1] ?? "")
    .filter(Boolean);
}

/**
 * Whether a module.config.ts declares a connector, read the same way:
 * `kind: "connector"`, or (before kit 2.21) `adapter`, `adapters` or
 * `cms.settingsTabFor` — the rule `moduleKind()` applies to a loaded manifest.
 */
export function isConnectorConfig(configText: string): boolean {
  return (
    /\bkind:\s*["']connector["']/.test(configText) ||
    /^\s*adapters?:\s*[[{]/m.test(configText) ||
    /^\s*settingsTabFor:/m.test(configText)
  );
}

export interface IncomingModule {
  slug: string;
  replaces: string[];
  connector: boolean;
}

export interface InstalledModule {
  slug: string;
  requires: string[];
  /** Its `database.tables`. */
  tables: string[];
}

export interface Replacement {
  /** The installed module that goes. */
  slug: string;
  /** The incoming module taking over its pins. */
  by: string;
}

export class ReplaceError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join("\n"));
  }
}

/**
 * Which installed modules an add replaces. Refuses (ReplaceError, every
 * problem listed) when another installed module still `requires` one, or
 * when a connector would replace a module that owns tables: a module's
 * tables are named after its slug, so no other module can take them over,
 * and a connector has no tables at all.
 */
export function planReplacements(
  incoming: IncomingModule[],
  installed: InstalledModule[],
): Replacement[] {
  const bySlug = new Map(installed.map((m) => [m.slug, m]));
  const incomingSlugs = new Set(incoming.map((m) => m.slug));
  const out: Replacement[] = [];
  const problems: string[] = [];
  for (const mod of incoming) {
    for (const old of mod.replaces) {
      const current = bySlug.get(old);
      if (!current || out.some((r) => r.slug === old)) continue;
      out.push({ slug: old, by: mod.slug });
      if (mod.connector && current.tables.length > 0) {
        problems.push(
          `${mod.slug} replaces "${old}", which has tables (${current.tables.join(", ")}) — a connector can only replace a module without tables`,
        );
      }
    }
  }
  const going = new Set(out.map((r) => r.slug));
  for (const r of out) {
    const dependents = installed.filter(
      (m) =>
        !going.has(m.slug) &&
        !incomingSlugs.has(m.slug) &&
        m.requires.includes(r.slug),
    );
    if (dependents.length > 0) {
      problems.push(
        `${r.by} replaces "${r.slug}", which ${dependents.map((d) => d.slug).join(", ")} still require${dependents.length === 1 ? "s" : ""} — update or remove ${dependents.length === 1 ? "it" : "them"} first`,
      );
    }
  }
  if (problems.length > 0) throw new ReplaceError(problems);
  return out;
}

/**
 * The pins with every `<from>/<file>` copied to `<to>/<file>` (same version,
 * target and hash), so the replacing module's identical migrations count as
 * applied instead of running again. The old keys stay (pins are append-only)
 * and a key the new module already has is never overwritten. A file the new
 * module ships under the same name with other content fails `mod sync`
 * ("changed after it was synced"), which is the point.
 */
export function carryPins(
  pins: MigrationPins,
  from: string,
  to: string,
): MigrationPins {
  const next = { ...pins.pins };
  for (const [key, pin] of Object.entries(pins.pins)) {
    if (!key.startsWith(`${from}/`)) continue;
    const moved = `${to}/${key.slice(from.length + 1)}`;
    if (!(moved in next)) next[moved] = { ...pin };
  }
  return { pins: next };
}

/**
 * The replaced module's Payload migrations that must leave the host
 * migrations index: those the replacing module doesn't ship under the same
 * name. `mod sync` deletes the old module's generated copies and writes the
 * new module's, so an entry the new module ships keeps resolving (same file
 * name, now its copy) and its ledger row keeps it from running twice; any
 * other entry would import a deleted file. Their ledger rows stay (harmless).
 */
export function payloadMigrationsToDeregister(
  oldNames: string[],
  newNames: string[],
): string[] {
  const kept = new Set(newNames);
  return oldNames.filter((n) => !kept.has(n));
}
