# Billing: data model

Billing keeps two stores. The purchase ledger lives in `public.mod_billing_*`
under RLS; clients read it directly. The catalog (plans, coupons) and a
read-only copy of subscriptions live in Payload's `cms` schema. Columns are
listed in `facts.generated.md`; only the ones that explain a relation are
shown here. Full background: `docs/BILLING.md` §2 and §10.

## Ledger tables (Supabase, `public`)

```
┌──────────────────────┐ user_id  ┌───────────────────────────────────┐
│ profiles (core)      │◄─────────┤ mod_billing_customer_links        │
│ id, email, is_staff  │ cascade  │ PK (user_id, provider)            │
│                      │          │ unique (provider, customer id)    │
│                      │          │ provider_customer_id, billing_    │
│                      │          │ email                             │
│                      │ user_id  ├───────────────────────────────────┤
│                      │◄─────────┤ mod_billing_customers (1.x, Stripe│
│                      │ cascade  │ only; still written, to be        │
│                      │          │ dropped) user_id unique,          │
│                      │          │ stripe_customer_id, billing_email │
└──────────────────────┘          └───────────────────────────────────┘
   ▲           ▲
   │ user_id   │ granted_by
   │ cascade   │ set null
┌──┴───────────┴────────────────────────┐ org_id  ┌────────────────────┐
│ mod_billing_subscriptions (ledger)    ├────────►│ organizations      │
│ id = provider's id: sub_…, cs_…, pi_…,│ cascade │ (core)             │
│      manual:<uuid> for staff grants   │         │ id, owner_id       │
│ user_id (buyer; null once they leave) │         └────────────────────┘
│ org_id (null = personal purchase)     │                   ▲
│ provider, kind, store, environment    │                   │ org_id
│ status, entitlement, plan_id (Payload │                   │ cascade
│   plan id as text, no FK)             │         ┌─────────┴──────────┐
│ price_id, current_period_end,         │         │ mod_billing_org_   │
│ cancel_at_period_end                  │         │ customer_links     │
│ provider_event_at (ordering guard),   │         │ PK (org_id,        │
│ stripe_event_at (1.x), granted_by,    │         │   provider)        │
│ note                                  │         │ provider_customer_ │
└──────────────────┬────────────────────┘         │ id, billing_email  │
                   │ price_id (stub row is        └────────────────────┘
                   ▼ inserted if missing)
┌──────────────────────────────┐ product_id ┌───────────────────────────┐
│ mod_billing_prices           ├───────────►│ mod_billing_products      │
│ id (provider's), provider,   │  cascade   │ id (provider's), provider │
│ unit_amount, currency, type, │            │ name (= plan tag name),   │
│ interval, interval_count     │            │ active, metadata          │
└──────────────────────────────┘            └───────────────────────────┘

┌──────────────────────┐ tag_id   ┌───────────────────────────────────┐
│ tags (core)          │◄─────────┤ mod_billing_managed_tags          │
│ id, name, is_system  │ cascade  │ tag_group: plan|status|cycle|store│
└──────────────────────┘          │ value                             │
   ▲ tag_id                       └───────────────────────────────────┘
┌──┴───────────────────┐
│ user_tags (core)     │  Billing adds and removes links only for tags
│ user_id, tag_id      │  listed in mod_billing_managed_tags
└──────────────────────┘  (manifest database.dml: tags, user_tags).

┌───────────────────────────────────┐  No foreign keys. One row per
│ mod_billing_webhook_events        │  claimed provider event. Stripe ids
│ id (evt_… or "<provider>:<id>"),  │  are bare; other providers are
│ provider, type, status            │  prefixed. Purged after 30 days.
│ (processing|done), claimed_at     │
└───────────────────────────────────┘

View mod_billing_entitlements (security_invoker = true)
  = mod_billing_subscriptions where status in (active, trialing)
    and not a manual grant past its current_period_end.
  Columns: user_id, entitlement, provider, store, kind, status,
  subscription_id, price_id, plan_id, cancel_at_period_end,
  expires_at, org_id. RLS of the caller applies.
```

Workspace membership comes from the core `memberships` table through
`private.user_org_ids()` and `private.user_admin_org_ids()`. Billing does
not reference `memberships` with a foreign key; it reads it to tag every
member of a workspace (`src/server/core/tags.ts`).

## Payload collections (`cms` schema) and how they map to the ledger

```
cms schema (Payload)                      Stripe / public schema
┌─────────────────────────────┐ save →    ┌──────────────────────────────┐
│ mod-billing-plans           │ syncPlan   │ Stripe product + price       │
│ name, slug, active,         ├───────────►│ metadata.payloadId (plan id) │
│ pricingType, interval,      │ (adapter)  │ metadata.payloadSite         │
│ intervalCount, unitAmount,  │            └──────────────┬───────────────┘
│ currency, trialDays,        │                           │ product.*,
│ introOffer, entitlement,    │                           │ price.* webhook
│ skipSync, syncStatus,       │                           ▼
│ syncError, lastSyncedAt     │            ┌──────────────────────────────┐
│ Stripe tab: stripeProductId,│            │ mod_billing_products /       │
│ stripePriceId,              │            │ mod_billing_prices           │
│ stripeIntroCouponId         │            └──────────────────────────────┘
└─────────────────────────────┘
   ▲ appliesTo (hasMany)  ▲ plan        mod_billing_subscriptions.plan_id
   │                      │             holds the plan id as text.
┌──┴──────────────────────┴───┐ syncCoupon ┌──────────────────────────────┐
│ mod-billing-coupons         ├───────────►│ Stripe coupon + promotion    │
│ name, code, active,         │ (adapter)  │ code (not mirrored to the    │
│ discountType, value,        │            │ ledger)                      │
│ duration, durationCount,    │            └──────────────────────────────┘
│ appliesTo, isWelcomeOffer,  │
│ timesRedeemed, syncStatus   │
│ Stripe tab: stripeCouponId, │
│ stripePromotionCodeId       │
└─────────────────────────────┘
   ▲ coupon (never written today)
┌──┴──────────────────────────┐   projectSubscriptionToCms   ┌───────────┐
│ mod-billing-subscriptions   │◄─────────────────────────────┤ ledger row│
│ read-only copy, keyed by    │  (adapter webhook, only when │ (newest   │
│ (provider,                  │   the event was applied)     │  event)   │
│  providerSubscriptionId)    │                              └───────────┘
│ user → users, plan → plans, │
│ status (+ "churned"), dates,│
│ providerCustomerId          │
└─────────────────────────────┘
```

- Plans and Coupons are the source of truth for the catalog. Providers push
  them out on save and mirror their own catalog back into
  `mod_billing_products/prices`.
- `mod_billing_subscriptions` is the source of truth for purchases. The CMS
  Subscriptions list is a copy for staff. Only Stripe's
  `customer.subscription.*` events write the copy; one-time purchases and
  staff grants never reach it (see SKILL.md → Known gaps).
- `user_id` is `on delete set null`: a workspace purchase outlives the member
  who bought it (null buyer), a personal one is deleted with them (trigger
  `mod_billing_subscriptions_ownerless`). `mod_billing_apply_subscription`
  stores a workspace purchase whose buyer is gone with a null `user_id`.
- The Stripe id columns on Plans and Coupons are created by billing's own
  Payload migrations (they date from billing 1.x). The Stripe adapter only
  adds the tab that shows them.

## Who can see what

| Table / view                          | Read                                        | Write                  | Policy / function                                                                                                       |
| ------------------------------------- | ------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `mod_billing_subscriptions`           | own rows, plus rows of workspaces you're in | service role only      | `"mod_billing_subscriptions: select own or workspace"` (`user_id = auth.uid()` or `org_id` in `private.user_org_ids()`) |
| `mod_billing_entitlements` (view)     | same as subscriptions (security_invoker)    | none (view)            | RLS of the caller on `mod_billing_subscriptions`                                                                        |
| `mod_billing_customer_links`          | own rows                                    | service role only      | `"mod_billing_customer_links: select own"`                                                                              |
| `mod_billing_customers` (1.x)         | own row                                     | service role only      | `"mod_billing_customers: select own"`                                                                                   |
| `mod_billing_org_customer_links`      | workspace owners and admins                 | service role only      | `"mod_billing_org_customer_links: select workspace admins"` (`private.user_admin_org_ids()`)                            |
| `mod_billing_products`                | everyone, including anonymous               | service role only      | `"mod_billing_products: read all"`                                                                                      |
| `mod_billing_prices`                  | everyone, including anonymous               | service role only      | `"mod_billing_prices: read all"`                                                                                        |
| `mod_billing_webhook_events`          | server only                                 | service role only      | RLS on, no policies                                                                                                     |
| `mod_billing_managed_tags`            | server only                                 | service role only      | RLS on, no policies                                                                                                     |
| `mod-billing-plans` (Payload)         | anyone (`anyone`)                           | CMS admins (`isAdmin`) | Payload access; versions readable by admins                                                                             |
| `mod-billing-coupons` (Payload)       | anyone (`anyone`)                           | CMS admins (`isAdmin`) | Payload access                                                                                                          |
| `mod-billing-subscriptions` (Payload) | owner or staff (`ownsOrStaff()`)            | nobody (all `false`)   | Written with `overrideAccess: true` by `projectSubscriptionToCms`                                                       |

Staff never get extra RLS rights. The staff support view reads through the
service role in `src/server/staff.ts`, after checking `profiles.is_staff`
on every call.

## Key SQL functions

All are `security definer` with `search_path = ''`, and all refuse the
`authenticated` and `anon` roles (error `42501`), so only the service role
can call them.

| Function                                                                   | Called by                                               | What it does                                                                                                   | Caller check                |
| -------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `mod_billing_apply_subscription(_row, _event_at)`                          | `applySubscription` / `recordSubscription`, `grantPlan` | Upserts one ledger row. Skips it when the stored row came from a newer event. Inserts a stub price if missing. | refuses authenticated, anon |
| `mod_billing_claim_event(_provider, _id, _type)`                           | `claimWebhookEvent`                                     | Claims an event: `claimed`, `duplicate` or `busy`. Takes over a claim older than five minutes.                 | refuses authenticated, anon |
| `mod_billing_finish_event(_provider, _id, _ok)`                            | `finishWebhookEvent`                                    | Marks a claim `done`, or deletes it so the provider's retry can run.                                           | refuses authenticated, anon |
| `mod_billing_user_id_by_email(_email)`                                     | `findUserIdByEmail` (guest checkout, anon merge)        | Indexed lookup on `lower(profiles.email)`.                                                                     | refuses authenticated, anon |
| `mod_billing_purge()`                                                      | kit housekeeping (`kit_register_housekeeping`)          | Deletes up to 10,000 event rows older than the retention cutoff.                                               | refuses authenticated, anon |
| `mod_billing_claim_webhook_event(_id, _type)`                              | nothing in 2.x (billing 1.x)                            | Stripe-only claim, kept for the previous release.                                                              | refuses authenticated, anon |
| `mod_billing_webhook_secret()` / `mod_billing_set_webhook_secret(_secret)` | nothing in 2.x (billing 1.x)                            | Reads or writes the Vault secret `mod_billing_stripe_webhook_secret`. The Stripe adapter has its own copies.   | refuses authenticated, anon |

Core functions billing relies on: `is_org_admin(_org)` (asked as the caller
before workspace checkout, portal and invoices), `private.user_org_ids()`,
`private.user_admin_org_ids()` and `audit_log_event(...)` (staff routes and
MCP writes).

## Scheduled jobs and housekeeping

| What                               | When / how                                      | Does                                                                                                                                                                                |
| ---------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mod-billing-tags`                 | `23 4 * * *` → `GET /api/mod/billing/cron/tags` | Marks staff grants past their end date as canceled, then re-derives billing tags for every user with a ledger row and every member of a workspace with one. Checks `isCronRequest`. |
| Retention `billing_webhook_events` | 30 days (`kit_register_retention`)              | `mod_billing_purge()` deletes old claimed events in batches of 10,000.                                                                                                              |
| `mod-billing-connect` (1.x)        | unregistered by migration 005                   | Moved to the Stripe adapter (`mod-billing-adapter-stripe-connect`).                                                                                                                 |
