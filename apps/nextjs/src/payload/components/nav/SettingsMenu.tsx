"use client";

import { PopupList, useAuth, useConfig } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

/**
 * The gear menu at the foot of the sidebar (`admin.components.settingsMenu`):
 * All Settings and what admins reach for most, plus everyone's own account.
 * Every link is also in the sidebar, and each page checks access itself.
 */
export function SettingsMenu() {
  const { user } = useAuth<{ roles?: string[] | null }>();
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const href = (path: `/${string}`) => formatAdminURL({ adminRoute, path });
  const isAdmin = (user?.roles ?? []).includes("admin");
  return (
    <PopupList.ButtonGroup>
      {isAdmin ? (
        <>
          <PopupList.Button href={href("/settings")}>
            All Settings
          </PopupList.Button>
          <PopupList.Button href={href("/collections/kit-modules")}>
            Modules
          </PopupList.Button>
          <PopupList.Button href={href("/updates")}>Updates</PopupList.Button>
        </>
      ) : null}
      <PopupList.Button href={href("/account")}>Your Account</PopupList.Button>
      {/* Your name, email and password, with the app's safeguards. */}
      <PopupList.Button href="/profile">Your App Profile</PopupList.Button>
    </PopupList.ButtonGroup>
  );
}
