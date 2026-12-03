# Stripe: extending it

Setup, key permissions and the Meet Dream contract are in `docs/STRIPE.md`.
The provider contract is in `docs/BILLING.md` §5. This page covers changes
inside the adapter.

## Recipes

### Handle a new Stripe webhook event

1. Add the event to `WEBHOOK_EVENTS` in `src/server/connect.ts`. The hourly
   check adds it to an endpoint the adapter created (`metadata.created_by
= "billing-adapter-stripe"`).
2. Through Meet Dream, the platform endpoint must subscribe to it too: add
   it to `webhookEvents` in
   `packages/mod-kit/contracts/stripe-connector.json` and ship it with
   meet-dream's side (docs/STRIPE.md §8).
3. Add a `case` to `applyEvent` in `src/server/webhook.ts`. It runs after
   the claim, so it may have side effects. Throw to make Stripe retry.
4. Write through billing's services only (`recordSubscription`,
   `linkCustomer`, `upsertPrice`, …). Pass `new Date(event.created * 1000)`
   as `eventAt`.
5. Cover it in `tests/webhook.test.ts` (in-memory admin client, signed test
   events).

### Sync a new plan or coupon field to Stripe

1. Add the field in billing (`modules/billing/src/payload/collections/`).
2. Map it in `src/server/catalog.ts` (`syncPlan` / `syncCoupon` build the
   input from the doc) and add it to `PlanSyncInput` / `CouponSyncInput`
   in `src/stripe/sync.ts`.
3. If it changes what Stripe charges, add it to `priceNeedsRecreate` (plans)
   or to the coupon recreate check, so a change makes a new object instead
   of an update.
4. Every object the sync creates must carry `metadata.payloadId` and
   `metadata.payloadSite` (`payloadMetadata` in `sync.ts`), or the orphan
   sweep can't find it.
5. Tests: `tests/sync.test.ts`, `tests/catalog.test.ts`.

### Add a Stripe setting

1. Add the field in `src/payload/settings.ts` (staff-only tab). Use a short
   field name; adapter tab columns share a Postgres name limit.
2. Read it through `stripeSettings()` (`src/stripe/client.ts`); pass `req`
   when you're inside a Payload hook.
3. Apply it in `createCheckout` (`src/server/provider.ts`) for hosted
   Checkout or in `express-intent` (`src/server/routes.ts`) for on-site.
4. Payload migration for the new settings column, then `pnpm mod sync`.

### Add a Stripe call through Meet Dream

Every forwarded call must be on meetdream.com's allow-list. Add the path to
`stripeCalls` in `packages/mod-kit/contracts/stripe-connector.json`, update
the fake in `tooling/web-e2e/stub-stripe.mjs`, and change meet-dream's
broker in the same release. Own-key installs don't need it, so a missing
entry only fails for connected sites.

### Add an on-site purchase type

On-site purchases are created at confirm time by `POST /express-intent`
and recorded by the webhook. Stamp `supabase_user_id`, `org_id`,
`plan_id` on the Stripe object's metadata. A PaymentIntent that is itself
the purchase must carry `purchase: ON_SITE_ONE_TIME` (`mapping.ts`), or
`payment_intent.succeeded` ignores it.

### Write another payment provider

Copy this module. See billing's `reference/extending.md` → Write a new
payment provider adapter.

## Traps

- **Stripe prices are immutable.** Never update a price's amount,
  currency or interval. Create a new price, point the plan at it, archive
  the old one. Coupons too: a changed discount or duration means a new
  coupon and promotion code.
- **Providers write only through core services.** No
  `.from("mod_billing_…")` writes here; import from
  `@acme/mod-billing/server`. Reading `mod_billing_webhook_events` for the
  panel's "Last event" is the one direct read.
- **Stripe is web-only (golden rule #4).** `platforms: { native: false }`.
  Never add a native export or import `stripe`/`@stripe/*` from code Metro
  can see.
- **Claim before side effects.** `handleStripeWebhook` claims, applies,
  then finishes. Guest invites, customer updates and tag syncs belong in
  `applyEvent`, after the claim. Answer `409` for `busy` so Stripe retries.
- **Re-fetch subscriptions.** `customer.subscription.*` apply
  `stripe.subscriptions.retrieve()`, not the payload, but stamp the write
  with `event.created`. Keep both, or out-of-order deliveries roll rows
  back.
- **Gate email matching on a paid status.** `/express-intent` lets anyone
  put any email on an unpaid customer. Only link a customer to an account
  by email when the subscription is `active` or `trialing`, and never
  mutate or mint a session for an existing account from `/guest-account`.
- **Secrets stay server-side.** `STRIPE_SECRET_KEY` and the webhook secret
  never go in `NEXT_PUBLIC_*` or settings. Through Meet Dream the site holds
  no Stripe secret at all; don't add code that needs one.
- **The webhook API version is pinned** to `Stripe.API_VERSION`. Bumping
  the `stripe` package changes payload shapes: update meetdream.com's
  Connect endpoint too, and delete self-registered endpoints so the hourly
  check recreates them (docs/STRIPE.md §8).
- **Write back with `skipProviderSync`.** Saving Stripe ids onto a plan
  without that context re-runs billing's catalog hook in a loop.
- **The seed doesn't sync through Meet Dream.** `stripeForSync` skips
  while `context.seeding` unless `STRIPE_SECRET_KEY` is set; seeded plans
  stay `unsynced` until "Sync Everything Now".
