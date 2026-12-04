import type { Config } from "payload";

/**
 * The billing module contributes no Payload plugins. Stripe → app sync is ONE
 * webhook (POST /api/mod/billing-adapter-stripe/webhook, in the adapter's
 * src/server/webhook.ts) that writes public.mod_billing_* and projects
 * subscriptions into the CMS; plans/coupons sync to every payment provider via
 * billing's catalog hook (./hooks/sync-with-providers.ts). @payloadcms/plugin-stripe (and its second
 * endpoint + secret) is no longer used.
 */
export const plugins: NonNullable<Config["plugins"]> = [];
