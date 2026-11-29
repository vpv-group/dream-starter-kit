"use client";

import {
  PopupList,
  useAuth,
  useConfig,
  useDocumentInfo,
  useFormFields,
} from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

const STAFF_ROLES = ["admin", "editor", "author"];

/**
 * Users → ⋯ → **View as User** (`editMenuItems`): opens the read-only view of
 * what this member sees (/admin/view-as/:id). Admins only, and only on a
 * saved member account (never a staff one).
 */
export function ViewAsUserMenuItem() {
  const { user } = useAuth<{ roles?: string[] | null }>();
  const { id, collectionSlug } = useDocumentInfo();
  const roles = useFormFields(([fields]) => fields.roles?.value);
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const isAdmin = (user?.roles ?? []).includes("admin");
  const isStaffAccount =
    Array.isArray(roles) &&
    roles.some((role) => STAFF_ROLES.includes(String(role)));
  if (!isAdmin || collectionSlug !== "users" || id == null || isStaffAccount) {
    return null;
  }
  return (
    <PopupList.Button
      href={formatAdminURL({ adminRoute, path: `/view-as/${String(id)}` })}
    >
      View as User
    </PopupList.Button>
  );
}
