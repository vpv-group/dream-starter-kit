import type { GlobalConfig } from "payload";

import { inSection } from "@acme/mod-kit";
import {
  lastModifiedByField,
  setGlobalLastModifiedBy,
} from "@acme/mod-kit/payload";

import { anyone, isAdmin, isStaff } from "../access";

/**
 * Settings → Community: how member comments are moderated
 * (docs/design/admin-navigation/PLAN.md §11.11). Its own global, so its
 * columns never touch `site-settings`: an early data migration reads that
 * global through the Local API, which would select columns a fresh database
 * doesn't have yet.
 */
export const CommunitySettings: GlobalConfig = {
  slug: "community-settings",
  label: "Community",
  admin: {
    ...inSection("settings", 50),
    description: "How member comments are moderated.",
  },
  access: { read: anyone, update: isStaff, readVersions: isAdmin },
  // History (PLAN §23.3): the last 20 saves, each with who made it.
  versions: { max: 20 },
  hooks: { beforeChange: [setGlobalLastModifiedBy] },
  fields: [
    lastModifiedByField(),
    {
      name: "commentsNeedApproval",
      label: "Comments Need Approval",
      type: "checkbox",
      defaultValue: false,
      admin: {
        description:
          "On: a member's new comment starts as Pending and appears once " +
          "someone on staff approves it (Community → Comments). Off: " +
          "comments appear right away.",
      },
    },
  ],
};
