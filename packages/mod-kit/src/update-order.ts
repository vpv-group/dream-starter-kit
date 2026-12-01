/**
 * Which module updates wait for another one (docs/MODULES.md → Updating
 * modules in order). A module's new release may rely on a newer release of a
 * module it `requires` (client-portal 0.3 uses columns crm 1.4 added), and
 * each update runs on its own branch from main, so updating both at once
 * builds the dependent against the old dependency. The safe order is
 * dependencies first: while a required module has an update of its own, the
 * dependent waits for it to merge.
 *
 * Pure, so the Updates bar, the Modules screen and `mod status` (the daily
 * check) share one rule. Only direct dependencies count: when they are
 * current the module can go, and a chain resolves one step per merge.
 */
export function updateWaitsFor(
  /** Slugs with an update available. */
  outdated: ReadonlySet<string>,
  /** The installed manifest's `requires` for a slug. */
  requiresOf: (slug: string) => readonly string[] | undefined,
): Map<string, string[]> {
  const waits = new Map<string, string[]>();
  for (const slug of outdated) {
    const deps = (requiresOf(slug) ?? []).filter(
      (dep) => dep !== slug && outdated.has(dep),
    );
    if (deps.length > 0) waits.set(slug, deps);
  }
  return waits;
}
