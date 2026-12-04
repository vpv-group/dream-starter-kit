import type { AdminSection } from "@acme/mod-kit";
import type { PermissionMap } from "@acme/mod-kit/permissions";
import {
  BUILT_IN_DEFAULTS,
  CORE_PERMISSIONS,
  levelAllows,
} from "@acme/mod-kit/permissions";

/**
 * Who sees what in the /admin sidebar (PLAN §20.2, §25 — Roles &
 * Permissions, docs/ROLES.md). Each section shows to whoever holds its
 * permission key, so editing a role in Settings → Roles & Permissions
 * changes the sidebar. Collection access stays the real boundary; this keeps
 * the sidebar to the work each role does, with no greyed-out links.
 *
 * With the built-in defaults:
 * - Owners and Admins see everything.
 * - Editors see Content, Community, Marketing, Channels (but not
 *   Navigation or AI Agents), the business sections and the Modules zone;
 *   not People, Commerce, Settings or System.
 * - Authors see Content only.
 */
export type StaffRole = "owner" | "admin" | "editor" | "author";

/** The permission each section needs (any level above none). */
export const SECTION_PERMISSION: Record<AdminSection, string> = {
  content: CORE_PERMISSIONS.content,
  community: CORE_PERMISSIONS.community,
  people: CORE_PERMISSIONS.people,
  sales: CORE_PERMISSIONS.business,
  support: CORE_PERMISSIONS.business,
  operations: CORE_PERMISSIONS.business,
  commerce: CORE_PERMISSIONS.commerce,
  marketing: CORE_PERMISSIONS.marketing,
  insights: CORE_PERMISSIONS.business,
  channels: CORE_PERMISSIONS.channels,
  settings: CORE_PERMISSIONS.settings,
  system: CORE_PERMISSIONS.settings,
};

/** Links inside a section that need their own permission. */
export const PATH_PERMISSION: Readonly<Record<string, string>> = {
  "/collections/nav-items": CORE_PERMISSIONS.navigation,
  "/globals/native-navigation": CORE_PERMISSIONS.navigation,
  "/ai-agents": CORE_PERMISSIONS.navigation,
  "/roles-permissions": CORE_PERMISSIONS.rolesManage,
};

/** @deprecated kept for older imports; use PATH_PERMISSION. */
export const ADMIN_ONLY_PATHS: readonly string[] = Object.keys(PATH_PERMISSION);

/** A person's highest legacy staff role, or null for members. */
export function staffRole(
  roles: readonly string[] | null | undefined,
): StaffRole | null {
  const list = roles ?? [];
  if (list.includes("owner")) return "owner";
  if (list.includes("admin")) return "admin";
  if (list.includes("editor")) return "editor";
  if (list.includes("author")) return "author";
  return null;
}

/** The permission map of a built-in staff role (tests, fallbacks). */
export function defaultPermissions(role: StaffRole): PermissionMap {
  return BUILT_IN_DEFAULTS[role];
}

const holds = (perms: PermissionMap, key: string) =>
  levelAllows(perms[key], "own");

/** Whether a person sees a sidebar group (`content`, `module:chat`, …). */
export function seesGroup(perms: PermissionMap, groupKey: string): boolean {
  if (groupKey.startsWith("module:")) {
    return holds(perms, CORE_PERMISSIONS.modules);
  }
  const key = SECTION_PERMISSION[groupKey as AdminSection] as
    string | undefined;
  // A group the kit doesn't know (a plugin's): whoever sees module tools.
  return holds(perms, key ?? CORE_PERMISSIONS.modules);
}

/** Whether a person sees a sidebar link, by its path. */
export function seesPath(perms: PermissionMap, path: string): boolean {
  const key = PATH_PERMISSION[path];
  return key ? holds(perms, key) : true;
}
