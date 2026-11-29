import type { CollectionConfig } from "payload";

import { inSection } from "@acme/mod-kit";
import { modAdminComponent, ownsOrStaff } from "@acme/mod-kit/payload";

/**
 * Read-only CMS copy of purchases from every payment provider, keyed by
 * (provider, providerSubscriptionId) and written EXCLUSIVELY by the provider
 * adapters' webhooks through `projectSubscriptionToCms` (../project.ts) — all
 * client/admin writes are disabled, every field is read-only in the UI.
 * Members read their own rows.
 *
 * public.mod_billing_subscriptions is the source of truth (RLS clients and
 * entitlement checks read it); this is the admin's view of it.
 */
export const Subscriptions: CollectionConfig = {
  slug: "mod-billing-subscriptions",
  // Namespaced slug + clean admin label (see Plans.ts).
  labels: { singular: "Subscription", plural: "Subscriptions" },
  admin: {
    // A read-only list under Commerce, for the overview and for counts (the
    // sidebar's past-due pill). The same rows show on each Plan and each user.
    ...inSection("commerce", 30),
    // The plan's name (linked virtual field: no column).
    useAsTitle: "planName",
    listSearchableFields: ["providerSubscriptionId", "providerCustomerId"],
    defaultColumns: [
      "user",
      "plan",
      "status",
      "lastPaymentAmount",
      "currentPeriodEnd",
    ],
    // Group By in the list (by plan or status).
    groupBy: true,
    description:
      "Members' subscriptions, written by your payment providers. Read-only: " +
      "change a subscription in the provider, and plans under Plans.",
    components: {
      edit: {
        // Staff support view for no-charge plans (decision Q4) and the
        // provider's own page for paid changes.
        beforeDocumentControls: [
          modAdminComponent("billing", "ManageInBillingButton"),
        ],
        editMenuItems: [modAdminComponent("billing", "OpenInStripeMenuItem")],
      },
    },
  },
  disableDuplicate: true,
  access: {
    read: ownsOrStaff(),
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    {
      // The page title (admin.useAsTitle): a virtual field linked to a
      // relationship, so no column.
      name: "planName",
      label: "Plan Name",
      type: "text",
      virtual: "plan.name",
      admin: { hidden: true },
    },
    {
      name: "user",
      type: "relationship",
      relationTo: "users",
      index: true,
      admin: { readOnly: true },
    },
    {
      name: "plan",
      type: "relationship",
      relationTo: "mod-billing-plans",
      index: true,
      admin: { readOnly: true },
    },
    {
      name: "coupon",
      type: "relationship",
      relationTo: "mod-billing-coupons",
      admin: { readOnly: true },
    },
    {
      name: "status",
      type: "select",
      required: true,
      index: true,
      options: [
        { label: "Trialing", value: "trialing" },
        { label: "Active", value: "active" },
        { label: "Past Due", value: "past_due" },
        { label: "Canceled", value: "canceled" },
        { label: "Churned", value: "churned" },
        { label: "Paused", value: "paused" },
      ],
      admin: { readOnly: true },
    },
    { name: "startedAt", type: "date", admin: { readOnly: true } },
    { name: "trialEndsAt", type: "date", admin: { readOnly: true } },
    { name: "currentPeriodStart", type: "date", admin: { readOnly: true } },
    { name: "currentPeriodEnd", type: "date", admin: { readOnly: true } },
    {
      name: "cancelAtPeriodEnd",
      type: "checkbox",
      defaultValue: false,
      admin: { readOnly: true },
    },
    { name: "canceledAt", type: "date", admin: { readOnly: true } },
    { name: "lastPaymentAt", type: "date", admin: { readOnly: true } },
    {
      name: "lastPaymentAmount",
      label: "Amount",
      type: "number",
      admin: {
        readOnly: true,
        description: "The last payment, in cents.",
        components: { Cell: modAdminComponent("billing", "MoneyCell") },
      },
    },
    {
      name: "provider",
      type: "text",
      index: true,
      defaultValue: "stripe",
      admin: { readOnly: true, description: "Who sold it, e.g. stripe." },
    },
    {
      name: "providerSubscriptionId",
      label: "Provider Subscription ID",
      type: "text",
      index: true,
      admin: { readOnly: true },
    },
    {
      name: "providerCustomerId",
      label: "Provider Customer ID",
      type: "text",
      index: true,
      admin: { readOnly: true },
    },
    {
      // Billing 1.x key (Stripe only); providerSubscriptionId replaces it.
      name: "stripeSubscriptionID",
      type: "text",
      unique: true,
      index: true,
      admin: { readOnly: true, hidden: true },
    },
    {
      name: "stripeCustomerID",
      type: "text",
      index: true,
      admin: { readOnly: true, hidden: true },
    },
  ],
};
