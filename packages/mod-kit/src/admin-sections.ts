/**
 * The /admin sidebar's sections (docs/design/admin-navigation/PLAN.md §6).
 *
 * The kit owns this list and its order. Collections, globals and module
 * screens are placed into a section; a section with nothing in it isn't
 * shown. A module that fits no section gets its own group in the "Modules"
 * zone instead (manifest `admin.section: "module"`, the default).
 *
 * Client-safe: plain data and helpers, no Payload import.
 */
export const ADMIN_SECTIONS = {
  content: { label: "Content", order: 10, zone: "main" },
  community: { label: "Community", order: 20, zone: "main" },
  people: { label: "People", order: 30, zone: "main" },
  sales: { label: "Sales", order: 40, zone: "main" },
  support: { label: "Support", order: 50, zone: "main" },
  operations: { label: "Operations", order: 60, zone: "main" },
  commerce: { label: "Commerce", order: 70, zone: "main" },
  marketing: { label: "Marketing", order: 80, zone: "main" },
  insights: { label: "Insights", order: 90, zone: "main" },
  channels: { label: "Channels", order: 100, zone: "main" },
  settings: { label: "Settings", order: 1000, zone: "settings" },
  system: { label: "System", order: 1100, zone: "settings" },
} as const satisfies Record<
  string,
  { label: string; order: number; zone: "main" | "settings" }
>;

export type AdminSection = keyof typeof ADMIN_SECTIONS;

export const ADMIN_SECTION_KEYS = Object.keys(ADMIN_SECTIONS) as [
  AdminSection,
  ...AdminSection[],
];

/** Where a collection or global sits in the sidebar (`admin.custom`). */
export interface AdminNavPlacement {
  /** The section it belongs to. */
  navSection?: AdminSection;
  /** The module whose own group (Modules zone) it belongs to. */
  navModule?: string;
  /** Order inside its group; lower first. Default 100. */
  navOrder?: number;
  /** A child: no sidebar link of its own; this collection's link stays active. */
  navParent?: string;
  /** The module that owns it (set by `pnpm mod sync`); hidden while disabled. */
  modSlug?: string;
}

/**
 * Put a collection or global in a sidebar section. Spread into its `admin`
 * block: `admin: { ...inSection("content", 20), useAsTitle: "title" }`.
 */
export function inSection(
  section: AdminSection,
  order = 100,
): { group: string; custom: AdminNavPlacement } {
  return {
    group: ADMIN_SECTIONS[section].label,
    custom: { navSection: section, navOrder: order },
  };
}

/**
 * Mark a collection as a child of another: it gets no sidebar link (its pages
 * stay reachable), and `parent`'s link is the active one while it's open.
 * Children are managed from the parent's page (a tab or a family tab).
 */
export function childOf(parent: string): {
  group: false;
  custom: AdminNavPlacement;
} {
  return { group: false, custom: { navParent: parent } };
}

/** Is `value` a section label (what `admin.group` holds for placed entities)? */
export function isAdminSectionLabel(value: unknown): boolean {
  return Object.values(ADMIN_SECTIONS).some((s) => s.label === value);
}
