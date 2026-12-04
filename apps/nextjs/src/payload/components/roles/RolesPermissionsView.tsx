import type { AdminViewServerProps } from "payload";
import { notFound } from "next/navigation";

import type { PermissionSubject } from "@acme/mod-kit/permissions";
import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { SettingsShell } from "../settings/SettingsShell";
import { RolesEditor } from "./RolesEditor";

/**
 * /admin/roles-permissions — Settings → Roles & Permissions (PLAN §25, #45;
 * docs/ROLES.md). Every role, its kind and how many people hold it; create
 * staff or partner roles; edit each role's permissions (none / own / all per
 * key, grouped by area and module). Whoever holds `roles.manage` (Owner and
 * Admin by default); only owners change the Owner and Admin roles. The data
 * and the writes go through /api/cms/roles as the signed-in person, so the
 * database enforces every rule.
 */
export function RolesPermissionsView(view: AdminViewServerProps) {
  const { req } = view.initPageResult;
  if (
    !can(
      req.user as PermissionSubject | null,
      CORE_PERMISSIONS.rolesManage,
      "all",
    )
  ) {
    notFound();
  }
  return (
    <SettingsShell
      crumbs={[
        { label: "All Settings", path: "/settings" },
        { label: "Roles & Permissions" },
      ]}
      description="Who can do what. Staff roles sign in to /admin; partner roles are outside collaborators who see only the accounts and contacts assigned to their partner company."
      title="Roles & Permissions"
      view={view}
    >
      <RolesEditor />
    </SettingsShell>
  );
}
