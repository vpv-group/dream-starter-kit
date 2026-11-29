"use client";

import { Button, useAuth, useDocumentInfo } from "@payloadcms/ui";

/**
 * Your own user page (and /admin/account) → **Open Your Profile**: the app's
 * /profile, where anyone changes their own name, email and password with the
 * app's safeguards (re-authentication, confirmations on both addresses).
 * Admins also have Change Password here (PLAN §11.26).
 */
export function AccountProfileLink() {
  const { user } = useAuth();
  const { id, collectionSlug } = useDocumentInfo();
  if (!user || collectionSlug !== "users" || String(id) !== String(user.id)) {
    return null;
  }
  return (
    <Button
      buttonStyle="secondary"
      el="anchor"
      margin={false}
      newTab
      size="medium"
      url="/profile"
    >
      Open Your Profile
    </Button>
  );
}
