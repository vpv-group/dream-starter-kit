import type { CollectionConfig } from "payload";

import { childOf } from "@acme/mod-kit";

import { isStaff, ownsOrStaff } from "../access";

/**
 * Who's in a course (`series` of kind `course`) — the anchor for relative
 * drip, gating and progress. One row per user+course via a compound unique
 * index (both sides are single relationships, so the index is expressible —
 * unlike the polymorphic favorites/reports). Enrollment is staff/manual for
 * now; self-enroll arrives with the member API bridge.
 */
export const Enrollments: CollectionConfig = {
  slug: "enrollments",
  admin: {
    description: "Who is taking which course, and how far they are.",
    ...childOf("users"),
    // The course's title (linked virtual field: no column).
    useAsTitle: "courseTitle",
    defaultColumns: [
      "user",
      "course",
      "status",
      "progressSummary",
      "enrolledAt",
    ],
    // Managed from the member's page (Users → Enrollments tab).
    components: {
      edit: {
        beforeDocumentControls: [
          {
            path: "~/payload/components/family/ParentBreadcrumb#ParentBreadcrumb",
            clientProps: { field: "user", parent: "users" },
          },
        ],
      },
    },
  },
  indexes: [{ fields: ["user", "course"], unique: true }],
  access: {
    read: ownsOrStaff(),
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  fields: [
    {
      // List-only column (W16): lessons finished.
      name: "progressSummary",
      type: "ui",
      label: "Progress",
      admin: {
        components: {
          Cell: "~/payload/components/enrollments/ProgressCell#ProgressCell",
        },
      },
    },
    {
      // The page title (admin.useAsTitle): a virtual field linked to a
      // relationship, so no column.
      name: "courseTitle",
      label: "Course Title",
      type: "text",
      virtual: "course.title",
      admin: { hidden: true },
    },
    {
      name: "user",
      type: "relationship",
      relationTo: "users",
      required: true,
      index: true,
    },
    {
      name: "course",
      type: "relationship",
      relationTo: "series",
      required: true,
      filterOptions: { kind: { equals: "course" } },
    },
    {
      name: "enrolledAt",
      type: "date",
      required: true,
      defaultValue: () => new Date().toISOString(),
      admin: { description: "Anchor for relative drip." },
    },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "active",
      options: [
        { label: "Active", value: "active" },
        { label: "Completed", value: "completed" },
        { label: "Refunded", value: "refunded" },
        { label: "Expired", value: "expired" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "source",
      type: "select",
      defaultValue: "manual",
      options: [
        { label: "Purchase", value: "purchase" },
        { label: "Subscription", value: "subscription" },
        { label: "Free", value: "free" },
        { label: "Manual", value: "manual" },
      ],
    },
    {
      // Billing (system module) coupling — delete this field if you remove
      // the billing module.
      name: "subscription",
      type: "relationship",
      relationTo: "mod-billing-subscriptions",
      admin: {
        condition: (data) => data.source === "subscription",
        description: "When access comes from a plan.",
      },
    },
    {
      name: "progress",
      type: "array",
      fields: [
        {
          name: "lesson",
          type: "relationship",
          relationTo: "lessons",
          required: true,
        },
        { name: "completedAt", type: "date" },
        { name: "percent", type: "number", min: 0, max: 100 },
      ],
    },
  ],
};
