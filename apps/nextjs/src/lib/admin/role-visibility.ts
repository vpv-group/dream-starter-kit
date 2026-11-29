import type { AdminSection } from "@acme/mod-kit";

/**
 * Who sees what in the /admin sidebar (PLAN §20.2, §25, decision Q9).
 * Collection access stays the real boundary; this keeps the sidebar to the
 * work each role does, with no greyed-out links.
 *
 * - Admins see everything.
 * - Editors see Content, Community, Marketing, Channels (but not
 *   Navigation or AI Agents) and the Modules zone; not People, Commerce,
 *   Settings or System.
 * - Authors see Content only.
 */
export type StaffRole = "admin" | "editor" | "author";

const RANK: Record<StaffRole, number> = { author: 1, editor: 2, admin: 3 };

/** The lowest role that sees each section. */
export const SECTION_MIN_ROLE: Record<AdminSection, StaffRole> = {
  content: "author",
  community: "editor",
  people: "admin",
  // Business modules' sections: editors, until Roles & Permissions (#45)
  // gives each module its own permission keys.
  sales: "editor",
  support: "editor",
  operations: "editor",
  commerce: "admin",
  marketing: "editor",
  insights: "editor",
  channels: "editor",
  settings: "admin",
  system: "admin",
};

/** Links that are admin-only inside a section editors see. */
export const ADMIN_ONLY_PATHS: readonly string[] = [
  "/collections/nav-items",
  "/globals/native-navigation",
  "/ai-agents",
];

/** A person's highest staff role, or null for members. */
export function staffRole(
  roles: readonly string[] | null | undefined,
): StaffRole | null {
  const list = roles ?? [];
  if (list.includes("admin")) return "admin";
  if (list.includes("editor")) return "editor";
  if (list.includes("author")) return "author";
  return null;
}

/** Whether a role sees a sidebar group (`content`, `module:chat`, …). */
export function seesGroup(role: StaffRole, groupKey: string): boolean {
  if (groupKey.startsWith("module:")) return RANK[role] >= RANK.editor;
  const min = SECTION_MIN_ROLE[groupKey as AdminSection] as
    StaffRole | undefined;
  // A group the kit doesn't know (a plugin's): editors and admins.
  return RANK[role] >= RANK[min ?? "editor"];
}

/** Whether a role sees a sidebar link, by its path. */
export function seesPath(role: StaffRole, path: string): boolean {
  return role === "admin" || !ADMIN_ONLY_PATHS.includes(path);
}
