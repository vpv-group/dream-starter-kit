import type { CollectionBeforeChangeHook, CollectionConfig } from "payload";

import { inSection } from "@acme/mod-kit";

import { isStaff } from "../access";

/**
 * Re-scheduling a `failed` notification starts its attempts over; otherwise
 * the first failure of the new run would mark it failed again at once.
 */
export const resetAttemptsOnReschedule: CollectionBeforeChangeHook = ({
  data,
  operation,
  originalDoc,
}) => {
  const previous = (originalDoc as { status?: string } | undefined)?.status;
  if (
    operation === "update" &&
    previous === "failed" &&
    (data as { status?: string }).status === "scheduled"
  ) {
    return { ...data, attempts: 0 };
  }
  return data;
};

/**
 * Staff-authored notifications across channels (push/email/SMS/in-app).
 * Sending is performed by the `dispatch-notifications` job (runDispatch in
 * @acme/mcp), which reads `scheduledAt`, retries failed sends (`attempts`)
 * and writes back `sentAt`/`sentCount`. Plain `status` select is safe here —
 * drafts are OFF (the reserved-name collision only exists with versions
 * enabled).
 */
export const Notifications: CollectionConfig = {
  slug: "notifications",
  labels: { singular: "Push Notification", plural: "Push Notifications" },
  // The dispatcher's "due and scheduled" scan.
  indexes: [{ fields: ["status", "scheduledAt"] }],
  trash: true,
  hooks: { beforeChange: [resetAttemptsOnReschedule] },
  admin: {
    description:
      "Push, email, SMS and in-app messages to members. Send now or schedule.",
    useAsTitle: "title",
    ...inSection("marketing", 10),
    defaultColumns: ["title", "audience", "status", "scheduledAt", "sentAt"],
    components: {
      edit: {
        // Sends what is in the form to the editor's own devices only.
        beforeDocumentControls: [
          {
            path: "~/payload/components/status/DocumentStatusPill#DocumentStatusPill",
            clientProps: {
              field: "status",
              options: [
                { value: "draft", label: "Draft", style: "light-gray" },
                { value: "scheduled", label: "Scheduled", style: "warning" },
                { value: "sending", label: "Sending", style: "warning" },
                { value: "sent", label: "Sent", style: "success" },
                { value: "failed", label: "Failed", style: "error" },
              ],
            },
          },
          "~/payload/components/notifications/SendTest#SendTestButton",
        ],
        editMenuItems: [
          "~/payload/components/notifications/SendTest#SendTestMenuItem",
        ],
      },
    },
  },
  access: {
    read: isStaff,
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  fields: [
    {
      name: "preview",
      type: "ui",
      admin: {
        position: "sidebar",
        components: {
          Field:
            "~/payload/components/notifications/NotificationPreviewField#NotificationPreviewField",
        },
      },
    },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "draft",
      options: [
        { label: "Draft", value: "draft" },
        { label: "Scheduled", value: "scheduled" },
        { label: "Sending", value: "sending" },
        { label: "Sent", value: "sent" },
        { label: "Failed", value: "failed" },
      ],
      admin: { position: "sidebar" },
    },
    {
      // Send attempts so far. A failed send goes back to `scheduled` for the
      // next dispatch run; after 5 attempts the status becomes `failed`.
      name: "attempts",
      type: "number",
      defaultValue: 0,
      admin: {
        readOnly: true,
        position: "sidebar",
        description: "Send attempts. Marked failed after 5.",
      },
    },
    {
      // Unnamed tabs: every field keeps its column (PLAN §11.13, W19).
      type: "tabs",
      tabs: [
        {
          label: "Message",
          fields: [
            { name: "title", type: "text", required: true },
            { name: "body", type: "textarea" },
            {
              name: "image",
              type: "upload",
              relationTo: "media",
              admin: { description: "Rich push image." },
            },
            {
              name: "deepLink",
              type: "text",
              admin: {
                description: "In-app route to open, e.g. /posts/welcome.",
              },
            },
            {
              name: "data",
              type: "json",
              admin: {
                disableListColumn: true,
                description: "Custom key/value payload.",
              },
            },
            {
              name: "channel",
              type: "select",
              hasMany: true,
              required: true,
              defaultValue: ["push"],
              options: [
                { label: "Push", value: "push" },
                { label: "Email", value: "email" },
                { label: "SMS", value: "sms" },
                { label: "In-app", value: "in_app" },
              ],
            },
            {
              name: "smsBody",
              label: "SMS Body",
              type: "text",
              maxLength: 160,
              admin: {
                condition: (data) =>
                  Array.isArray(data.channel) && data.channel.includes("sms"),
                description:
                  "Short SMS variant (≤160 chars). Sends require smsOptIn + phone.",
              },
            },
          ],
        },
        {
          label: "Audience",
          fields: [
            {
              name: "audienceReach",
              type: "ui",
              admin: {
                components: {
                  Field:
                    "~/payload/components/notifications/AudienceReach#AudienceReach",
                },
              },
            },
            {
              name: "audience",
              type: "select",
              required: true,
              defaultValue: "all",
              options: [
                { label: "All members", value: "all" },
                { label: "Segment", value: "segment" },
                { label: "Specific users", value: "users" },
              ],
            },
            {
              name: "segment",
              type: "json",
              admin: {
                condition: (data) => data.audience === "segment",
                description: "Filter criteria for the send job.",
              },
            },
            {
              name: "targetUsers",
              type: "relationship",
              relationTo: "users",
              hasMany: true,
              admin: { condition: (data) => data.audience === "users" },
            },
          ],
        },
        {
          label: "Schedule",
          fields: [
            {
              name: "scheduledAt",
              label: "Scheduled For",
              type: "date",
              admin: { date: { pickerAppearance: "dayAndTime" } },
            },
            {
              name: "sentAt",
              type: "date",
              admin: { readOnly: true, description: "Set by the send job." },
            },
            {
              type: "row",
              fields: [
                {
                  name: "sentCount",
                  type: "number",
                  defaultValue: 0,
                  admin: { readOnly: true },
                },
                {
                  name: "openCount",
                  type: "number",
                  defaultValue: 0,
                  admin: { readOnly: true },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};
