/**
 * The last-known set of disabled modules, readable synchronously.
 *
 * Payload's `admin.hidden` runs synchronously, so a module's collections
 * can't await the CMS to learn whether the module is disabled. This holds the
 * answer in memory instead: `lib/mod/enabled.ts` fills it whenever it reads
 * the CMS, and the Modules collection updates it the moment a module is
 * toggled. Until the first read it's empty, which reads as "nothing disabled"
 * (the same fail-open default as enabled.ts).
 *
 * Dependency-free on purpose: the generated Payload registry imports it, and
 * anything heavier would create an import cycle through the Payload config.
 */
let disabled: ReadonlySet<string> = new Set();
/** A module was just toggled: enabled.ts should re-read instead of trusting its cache. */
let stale = false;

/** Is this module disabled, as of the last read? */
export function isModuleDisabledCached(slug: string): boolean {
  return disabled.has(slug);
}

/** Replace the whole set (after a read of the Modules collection). */
export function setDisabledModules(slugs: Iterable<string>): void {
  disabled = new Set(slugs);
}

/** Record one module's state (after it's toggled in /admin). */
export function setModuleDisabled(slug: string, isDisabled: boolean): void {
  const next = new Set(disabled);
  if (isDisabled) next.add(slug);
  else next.delete(slug);
  disabled = next;
  stale = true;
}

/** True once after a toggle, so the next reader refreshes from the CMS. */
export function takeDisabledModulesStale(): boolean {
  const was = stale;
  stale = false;
  return was;
}
