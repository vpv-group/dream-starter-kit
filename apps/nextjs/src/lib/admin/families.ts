/**
 * Admin "families": sibling lists that belong together and share one sidebar
 * link (docs/design/admin-navigation/PLAN.md §9). Each member's list shows
 * the family's tabs under its title (`FamilyTabs`), and the sidebar keeps the
 * first member's link active on every member's pages (`childOf()` for
 * collections and globals, `NAV_EXTRA_PATHS` for custom views).
 *
 * Paths are admin-relative.
 */
export interface FamilyMember {
  label: string;
  path: string;
}

export const FAMILIES = {
  taxonomy: [
    { label: "Categories", path: "/collections/categories" },
    { label: "Tag Groups", path: "/collections/tag-groups" },
  ],
  spaces: [
    { label: "Space Groups", path: "/collections/space-groups" },
    { label: "Spaces", path: "/collections/community-spaces" },
  ],
  navigation: [
    { label: "Web App", path: "/collections/nav-items" },
    { label: "iOS & Android App", path: "/navigation/app" },
  ],
} as const satisfies Record<string, readonly FamilyMember[]>;

export type FamilyKey = keyof typeof FAMILIES;

/**
 * Custom-view paths that belong to a sidebar link, by the link's collection
 * or global slug: the link stays active on them.
 */
export const NAV_EXTRA_PATHS: Record<string, string[]> = {
  "nav-items": ["/navigation/app"],
  // A module's page (/modules/<slug>) belongs to System › Modules.
  "kit-modules": ["/modules"],
};

/** Is `path` (admin-relative) this member's page, or a page under it? */
export function isFamilyMemberActive(
  member: FamilyMember,
  path: string,
): boolean {
  return path === member.path || path.startsWith(`${member.path}/`);
}
