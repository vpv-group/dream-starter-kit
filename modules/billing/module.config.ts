import { defineModule } from "@acme/mod-kit";

/**
 * Billing — the provider-neutral billing core (docs/BILLING.md). It owns what
 * every payment provider shares: the Payload catalog (plans, coupons, the
 * /pricing page), the purchase ledger in mod_billing_* (customer links,
 * subscriptions and one-time purchases, keyed by provider), entitlements
 * (`usePremium`, the mod_billing_entitlements view, the server
 * `getViewerEntitlement` service), billing tags on users, the read-only CMS
 * subscriptions list, `/billing` and webhook-claim idempotency.
 *
 * Payment providers are ADAPTER modules (`adapter.for: "billing"`):
 * billing-adapter-stripe ships preinstalled; an in-app purchase adapter
 * (e.g. RevenueCat) plugs in the same way. Billing calls out to them through
 * `getModAdapters("billing")` / `useModAdapters("billing")` and never imports
 * them; they call in through `@acme/mod-billing/server`'s core services.
 *
 * database.dml: billing tags live in the core tags/user_tags tables.
 */
export default defineModule({
  slug: "billing",
  name: "Billing",
  version: "2.11.1",
  kitCompat: ">=2.13.0 <3",
  description:
    "Plans, purchases and entitlements, with pluggable payment providers.",
  // Web: no menu item, the user menu (sidebar footer) links /billing.
  nav: {
    native: [
      {
        title: "Pricing",
        href: "/a/billing",
        icon: "IconCreditCard",
        order: 55,
      },
    ],
  },
  routes: {
    web: [
      { path: "", component: "BillingPage", mount: "/billing" },
      {
        path: "",
        component: "PricingPage",
        area: "public",
        mount: "/pricing",
        rsc: true,
        metadata: "pricingMetadata",
      },
      {
        path: "",
        component: "CheckoutPage",
        area: "public",
        mount: "/checkout",
        rsc: true,
        metadata: "checkoutMetadata",
      },
      {
        path: "return",
        component: "CheckoutReturnPage",
        area: "public",
        mount: "/checkout",
        rsc: true,
        metadata: "checkoutReturnMetadata",
      },
    ],
    native: [{ path: "", component: "PricingScreen" }],
  },
  dashboard: {
    member: [
      {
        id: "main",
        title: "Plan",
        description: "Your plan, with Upgrade or Manage billing.",
        web: "BillingWidget",
        native: "BillingWidget",
        sizes: ["1x1", "2x1"],
        default: { order: 10 },
      },
    ],
  },
  /** The host wraps premium post bodies in this slot (paywall + gate). */
  slots: { web: { "premium-content": "PremiumContent" } },
  server: {
    routes: true,
    publicRoutes: true,
    services: true,
    // billing_* tools on the remote MCP server (/mcp): read, create, edit,
    // delete and re-sync plans and coupons (src/server/mcp.ts).
    mcp: true,
  },
  admin: {
    // Warns on Modules → Billing when no payment provider is installed or
    // connected (before the providers' own panels).
    settingsComponent: true,
    // The Plans page's Save button (asks before a price change) and its
    // ⋯ Resync with Payment Providers (src/admin/plan-actions.tsx).
    components: true,
    // Plans, Coupons and Subscriptions make up the Commerce section, and
    // "Billing Settings" is linked there too.
    section: "commerce",
    ownsSection: true,
    // Past-due subscriptions show as a count on Commerce › Subscriptions
    // (src/admin-server), which also supplies billing's alerts, setup steps
    // and its tiles and card on the admin Home.
    navBadges: true,
    attention: true,
    setupSteps: true,
    listStats: true,
    home: {
      stats: [
        { id: "subscriptions", label: "Active Subscriptions" },
        { id: "revenue", label: "Monthly Revenue" },
      ],
      card: true,
    },
  },
  database: {
    tables: [
      "mod_billing_customers",
      "mod_billing_customer_links",
      "mod_billing_org_customer_links",
      "mod_billing_webhook_events",
      "mod_billing_products",
      "mod_billing_prices",
      "mod_billing_subscriptions",
      "mod_billing_managed_tags",
    ],
    dml: ["tags", "user_tags"],
  },
  cms: {
    collections: [
      "mod-billing-plans",
      "mod-billing-coupons",
      "mod-billing-subscriptions",
    ],
    hasPlugins: true,
    hasMigrations: true,
    hasSeed: true,
    hasSettings: true,
    // The Subscriptions tab on the kit's Users page (payload/collection-tabs).
    hasCollectionTabs: true,
  },
});
