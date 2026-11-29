import type { CollectionConfig } from "payload";

import { inSection } from "@acme/mod-kit";

import { isStaff } from "../access";
import { assignOwner } from "../hooks/assign-owner";
import { incrementReportCount } from "../hooks/report-count";
import { uniquePolymorphic } from "../hooks/unique-polymorphic";

/**
 * Member reports on wall posts and comments — the moderation queue. One OPEN
 * report per reporter+target (hook-enforced; resolved reports don't block a
 * re-report). Filing increments the target's `reportCount`.
 *
 * Staff act from the report itself (PLAN §11.11): **Resolve** / **Dismiss**,
 * and ⋯ **Remove Content** (the target goes to the Trash) / **Suspend User**
 * (its author's Account Status), through /api/cms/moderation. Status and
 * resolution are read-only on the form: those actions set them.
 */
export const Reports: CollectionConfig = {
  slug: "reports",
  admin: {
    ...inSection("community", 60),
    defaultColumns: ["reason", "target", "reporter", "status", "createdAt"],
    description: "Moderation queue for member-reported content.",
    components: {
      edit: {
        beforeDocumentControls: [
          {
            path: "~/payload/components/status/DocumentStatusPill#DocumentStatusPill",
            clientProps: {
              field: "status",
              options: [
                { value: "open", label: "Open", style: "warning" },
                { value: "reviewing", label: "Reviewing", style: "warning" },
                { value: "actioned", label: "Actioned", style: "success" },
                { value: "dismissed", label: "Dismissed", style: "light-gray" },
              ],
            },
          },
          "~/payload/components/moderation/ReportActions#ReportActionButtons",
        ],
        editMenuItems: [
          "~/payload/components/moderation/ReportActions#ReportMenuItems",
        ],
      },
    },
  },
  access: {
    read: isStaff,
    create: ({ req: { user } }) => Boolean(user),
    update: isStaff,
    delete: isStaff,
  },
  hooks: {
    beforeChange: [assignOwner("reporter")],
    beforeValidate: [
      uniquePolymorphic({
        collection: "reports",
        ownerField: "reporter",
        message: "You already have an open report on this item.",
        where: { status: { in: ["open", "reviewing"] } },
      }),
    ],
    afterChange: [incrementReportCount],
  },
  fields: [
    {
      name: "reportedContent",
      type: "ui",
      admin: {
        position: "sidebar",
        components: {
          Field: "~/payload/components/moderation/ReportTarget#ReportTarget",
        },
      },
    },
    {
      name: "reporter",
      type: "relationship",
      relationTo: "users",
      required: true,
      index: true,
    },
    {
      name: "target",
      type: "relationship",
      relationTo: ["community-posts", "comments"],
      required: true,
    },
    {
      name: "reason",
      type: "select",
      required: true,
      options: [
        { label: "Spam", value: "spam" },
        { label: "Harassment", value: "harassment" },
        { label: "Hate", value: "hate" },
        { label: "Nudity", value: "nudity" },
        { label: "Violence", value: "violence" },
        { label: "Misinformation", value: "misinformation" },
        { label: "Other", value: "other" },
      ],
    },
    { name: "details", type: "textarea" },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "open",
      index: true,
      options: [
        { label: "Open", value: "open" },
        { label: "Reviewing", value: "reviewing" },
        { label: "Actioned", value: "actioned" },
        { label: "Dismissed", value: "dismissed" },
      ],
      admin: {
        position: "sidebar",
        readOnly: true,
        description: "Set by Resolve and Dismiss.",
      },
    },
    {
      name: "resolution",
      type: "select",
      defaultValue: "none",
      options: [
        { label: "None", value: "none" },
        { label: "Hidden", value: "hidden" },
        { label: "Deleted", value: "deleted" },
        { label: "Warned", value: "warned" },
        { label: "Suspended", value: "suspended" },
        { label: "Banned", value: "banned" },
      ],
      admin: { position: "sidebar", readOnly: true },
    },
    {
      name: "resolvedBy",
      type: "relationship",
      relationTo: "users",
      admin: { position: "sidebar", readOnly: true },
    },
    {
      name: "resolvedAt",
      type: "date",
      admin: {
        position: "sidebar",
        readOnly: true,
        date: { pickerAppearance: "dayAndTime" },
      },
    },
  ],
};
