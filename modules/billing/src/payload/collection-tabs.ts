import { defineAdapterCollectionTab } from "@acme/mod-kit/payload";

/**
 * Billing's tab on the kit's Users page: the member's subscriptions, as a
 * read-only list (a join, so nothing is stored on the user). Removing the
 * billing module removes the tab; core never imports billing for it.
 */
export const collectionTabs = [
  defineAdapterCollectionTab({
    slug: "billing",
    target: "core",
    collection: "users",
    label: "Subscriptions",
    description:
      "Written by your payment providers. To change one, use the provider's " +
      "dashboard or the member's /billing page.",
    fields: [
      {
        name: "subscriptions",
        type: "join",
        collection: "mod-billing-subscriptions",
        on: "user",
        defaultSort: "-startedAt",
        admin: {
          allowCreate: false,
          defaultColumns: ["plan", "status", "currentPeriodEnd", "provider"],
        },
      },
    ],
  }),
];
