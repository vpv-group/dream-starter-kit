# Stripe: data model

The adapter owns no tables (`database.tables: []`). It writes billing's
ledger through billing's core services, keeps one secret in Supabase Vault,
and stores Stripe ids in columns on billing's Plans and Coupons. Billing's
own diagram is in `modules/billing/.claude/skills/billing/reference/erd.md`.

## What it reads and writes

```
 Stripe (your account, or a connected account via meetdream.com)
 ┌──────────────────────────────────────────────────────────────────────┐
 │ products · prices · coupons · promotion codes · customers ·          │
 │ subscriptions · checkout sessions · payment intents · webhook        │
 │ endpoints     (every catalog object: metadata.payloadId/payloadSite) │
 └──────────┬────────────────────────────────────────────▲──────────────┘
   events   │ POST /api/mod/billing-adapter-stripe/      │ API calls
            │ webhook (signed)                           │ (src/stripe/
            ▼                                            │  client.ts)
 ┌──────────────────────────────┐            ┌───────────┴──────────────┐
 │ src/server/webhook.ts        │            │ src/server/provider.ts,  │
 │ claim → apply → finish       │            │ routes.ts, catalog.ts,   │
 └──────────┬───────────────────┘            │ connect.ts               │
            │ @acme/mod-billing/server       └───────────▲──────────────┘
            ▼ (core services only)                       │ syncPlan /
 ┌──────────────────────────────────────┐                │ syncCoupon
 │ billing ledger (public)              │    ┌───────────┴──────────────┐
 │ mod_billing_webhook_events (claims)  │    │ billing Payload (cms)    │
 │ mod_billing_subscriptions            │    │ mod-billing-plans:       │
 │ mod_billing_customer_links           │    │   stripeProductId,       │
 │ mod_billing_org_customer_links       │    │   stripePriceId,         │
 │ mod_billing_customers (1.x mirror)   │    │   stripeIntroCouponId    │
 │ mod_billing_products / _prices       │    │ mod-billing-coupons:     │
 └──────────────────────────────────────┘    │   stripeCouponId,        │
                                             │   stripePromotionCodeId  │
 ┌──────────────────────────────────────┐    │ mod-billing-subscriptions│
 │ Supabase Vault                       │    │   (projectSubscription-  │
 │ mod_billing_stripe_webhook_secret    │    │    ToCms)                │
 │ (name kept from billing 1.x)         │    └──────────────────────────┘
 └──────────────────────────────────────┘
```

Direct writes outside billing's services (both on core tables, not
billing's):

- `profiles.display_name` / `profiles.phone` from the buyer's checkout or
  wallet details (`persistBuyerDetails`, `src/server/webhook.ts:93`; and
  `phone` for a new guest, `src/server/routes.ts:394`).
- `auth.users` through the Supabase admin API: invites, `user_metadata`
  (billing address, billing email), `email_confirm`, one-time magic-link
  tokens for new guest buyers.

How Stripe ids map to the ledger:

| Stripe object                                   | Ledger row                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `sub_…` subscription                            | `mod_billing_subscriptions.id`, `kind = subscription`               |
| `cs_…` Checkout Session (payment)               | `mod_billing_subscriptions.id`, `kind = one_time` (hosted)          |
| `pi_…` PaymentIntent (on-site)                  | `mod_billing_subscriptions.id`, `kind = one_time` (Payment Element) |
| `cus_…` customer                                | `mod_billing_customer_links` or `mod_billing_org_customer_links`    |
| `prod_…` / `price_…`                            | `mod_billing_products` / `mod_billing_prices`                       |
| `evt_…` event                                   | `mod_billing_webhook_events.id` (bare, `provider = stripe`)         |
| `metadata.supabase_user_id`                     | `user_id`                                                           |
| `metadata.org_id`                               | `org_id` (workspace purchase)                                       |
| `metadata.plan_id` / price `metadata.payloadId` | `plan_id`                                                           |

## Who can see what

| Item                                      | Read                                 | Write                                    | Policy / function                                                        |
| ----------------------------------------- | ------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------ |
| Vault `mod_billing_stripe_webhook_secret` | service role only                    | service role only                        | `mod_billing_adapter_stripe_webhook_secret()` / `…_set_webhook_secret()` |
| Billing's ledger tables                   | see billing's erd.md                 | service role, via billing's services     | billing's RLS                                                            |
| Stripe id fields on Plans/Coupons         | anyone (collections are public read) | the catalog sync only (read-only fields) | Payload; written with `skipProviderSync`                                 |
| Stripe tab on Modules → Billing           | staff only                           | staff                                    | `defineAdapterSettings` locks adapter tabs                               |
| `GET /config`                             | anyone                               | n/a                                      | Public values only: publishable key, account id, options                 |
| `/admin/*` connector routes               | CMS `admin` role                     | CMS `admin` role                         | `adminOnly` in `src/server/index.ts` (Payload `users.roles`)             |

## Key SQL functions

| Function                                                 | Called by                                                                | What it does                                           | Caller check                |
| -------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------ | --------------------------- |
| `mod_billing_adapter_stripe_webhook_secret()`            | webhook (`resolveWebhookSecrets`), `GET /admin/status`, `connect.ts`     | Returns the Vault secret.                              | refuses authenticated, anon |
| `mod_billing_adapter_stripe_set_webhook_secret(_secret)` | `ensureStripeWebhook`, Meet Dream registration, `drop.sql` (with `null`) | Creates or updates the Vault secret; `null` blanks it. | refuses authenticated, anon |

It also calls billing's `mod_billing_claim_event`, `mod_billing_finish_event`,
`mod_billing_apply_subscription` and `mod_billing_user_id_by_email`
through billing's services, and core `audit_log_event` (webhook
registration, legacy endpoint disabling).

## Scheduled jobs and housekeeping

| Job                                  | Cron         | Route                                              | Does                                                                                                                                                                                                        |
| ------------------------------------ | ------------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mod-billing-adapter-stripe-connect` | `41 * * * *` | `GET /api/mod/billing-adapter-stripe/cron/connect` | `ensureStripeWebhook`: registers the endpoint (own keys) or the webhook target (Meet Dream), stores the secret, disables this install's legacy endpoints. Skips without a public https URL or a credential. |

Claimed events are purged by billing's housekeeping (30 days). `drop.sql`
unregisters the schedule and blanks the Vault secret.
