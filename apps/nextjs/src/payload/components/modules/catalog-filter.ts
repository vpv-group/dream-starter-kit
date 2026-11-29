import type { CatalogEntry } from "./use-modules-admin";

/** Paid modules come from the Dream registry, free ones from a public repo. */
export const isPaidEntry = (entry: CatalogEntry): boolean =>
  entry.paid ?? (entry.access ? entry.access === "paid" : !entry.repo);

/** Install Module drawer filters (W20). */
export const CATALOG_FILTERS = [
  { value: "all", label: "All" },
  { value: "free", label: "Free" },
  { value: "paid", label: "Paid" },
  { value: "not-installed", label: "Not Installed" },
] as const;

export type CatalogFilter = (typeof CATALOG_FILTERS)[number]["value"];

/**
 * The catalog entries matching a search (name, slug or description, any
 * case) and a filter. Order is kept.
 */
export function filterCatalog(
  entries: CatalogEntry[],
  query: string,
  filter: CatalogFilter,
  installed: ReadonlySet<string>,
): CatalogEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter === "free" && isPaidEntry(entry)) return false;
    if (filter === "paid" && !isPaidEntry(entry)) return false;
    if (filter === "not-installed" && installed.has(entry.slug)) return false;
    if (!q) return true;
    return [entry.name, entry.slug, entry.description ?? ""].some((text) =>
      text.toLowerCase().includes(q),
    );
  });
}
