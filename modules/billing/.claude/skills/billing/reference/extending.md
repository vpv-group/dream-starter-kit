# Billing: extending it

Read `docs/BILLING.md` §5–§6 first: it holds the full provider contracts.
This page is the short route through them.

## Recipes

### Add a column to the ledger

1. New migration `supabase/migrations/NNN_<what>.sql` (never edit a shipped
   one). Expand only: nullable or defaulted.
2. If providers write it, add it to `mod_billing_apply_subscription` with
   `create or replace` (keep the signature `(_row jsonb, _event_at
timestamptz)`; read the new key from `_row` so older callers still work),
   then to `NormalizedSubscription` (`src/server/core/types.ts`) and
   `subscriptionRow` (`src/server/core/ledger.ts`).
3. If clients read it through `mod_billing_entitlements`, re-create the
   view with the column appended at the end (never reorder).
4. `pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs billing`.

### Add a plan field that syncs to providers

1. Add the field to `src/payload/collections/Plans.ts`, inside the right tab
   (Details or Pricing). Tabs are unnamed, so the column sits at the doc
   root. Mark it `disableBulkEdit` if a change should create a new provider
   price.
2. `pnpm cms:gen-types`, then `pnpm mod payload-migrate` to write a Payload
   migration under `src/payload/migrations/` (commit it).
3. Each provider maps it in its `syncPlan`. For Stripe: add it to
   `PlanSyncInput` and `syncPlanToStripe` in
   `modules/billing-adapter-stripe/src/stripe/sync.ts`, pass it from
   `src/server/catalog.ts`, and decide whether it belongs in
   `priceNeedsRecreate` (anything that changes what Stripe charges does).
4. If the Plans Save button should warn about it, add it to
   `src/admin/price-change.ts` (tested in `tests/price-change.test.ts`).
5. If MCP clients should set it, add it to the plan input schema and
   checks in `src/server/mcp.ts`, and to `tests/mcp.test.ts`.
6. Show it where buyers see plans: `src/web-server/pricing-page.tsx`,
   `src/web/checkout/plan-summary.tsx`, `src/paywall-copy.ts`,
   `src/native/pricing-screen.tsx`.

### Write a new payment provider adapter

Follow `docs/BILLING.md` §6; copy `modules/billing-adapter-stripe`.

1. `pnpm mod create billing-adapter-<x>`; set `requires: ["billing"]`,
   `adapter: { for: "billing", server: true, web: "webProvider" }` (or
   `native:` for an in-app provider), `server.publicRoutes: true`,
   `cms.settingsTabFor: "billing"`.
2. `./server` exports `adapter: BillingProvider`. Required: `id` (stored as
   `provider` on every row), `label`, `platforms`, `isConfigured()`.
   Everything else is optional; implement what the provider supports.
3. Webhook in `publicRoutes`: verify the signature, then
   `claimWebhookEvent` → side effects → `recordSubscription` →
   `finishWebhookEvent(ok)`. Answer `200 {duplicate: true}` for
   `duplicate`, `409` for `busy`, and `500` after releasing the claim on
   failure.
4. Make row ids unique across providers: prefix them (`rc:<id>`). Pass the
   provider's event time as `eventAt` so the ordering guard works.
5. Map statuses onto `BillingStatus` (Stripe's vocabulary; the SQL check
   constraint enforces it). Set `store`, `environment`, `kind`, `planId`
   and `entitlement` (read it from the plan; see Traps).
6. `./payload`: `defineAdapterSettings({ target: "billing", key: "<x>" })`
   and `defineAdapterCollectionTab` for your ids on Plans/Coupons.
7. Secrets go in `./env` or through `getConnectorBroker()`, never in
   settings.
8. Tests: copy `modules/billing-adapter-stripe/tests/webhook.test.ts` (it
   uses an in-memory admin client).

### Add a billing tag group

1. Add the group to `TagGroup`, `TAG_DEFAULTS` and `desiredBillingTags` in
   `src/server/core/tags.ts`, with its placeholder in `fill()`.
2. New migration: widen the `mod_billing_managed_tags.tag_group` check
   constraint (drop and re-add it; expand only).
3. Add a `tagGroup(...)` entry in `src/payload/settings.ts` (Tags tab) and
   a Payload migration for the new settings columns.
4. If it needs data `loadTagInputs` doesn't read yet, extend `TagInput` and
   the query there.
5. Cover it in `tests/tags.test.ts`. The daily `cron/tags` run and the
   "Re-sync every member's billing tags on save" box pick it up.

### Add an entitlement level

Today there are two: `premium` (gates premium content) and `members`
(selectable on a plan, but nothing reads it; see SKILL.md → Known gaps).

1. New migration: widen the `entitlement` check on
   `mod_billing_subscriptions`.
2. Add the option to `Plans.entitlement` and a Payload migration.
3. Widen `NormalizedSubscription.entitlement` and `GrantInput` handling in
   `src/server/core/grants.ts` (it maps anything but `members` to
   `premium` today).
4. Make providers carry the plan's entitlement onto the row (Stripe's
   `normalizeSubscription` doesn't yet).
5. Add a reader: a hook next to `usePremium` (`src/hooks/`), a field on
   `ViewerEntitlement` (`src/server/core/entitlement.ts`), and the host's
   content access check if content should use it.

### Add a staff support action

Staff routes live in `src/server/staff.ts` behind `staffOnly` (checks
`profiles.is_staff`, then hands over the service-role client). Write an
audit entry with `audit(...)` for every view or change. Never let a staff
route change a paid subscription: only rows with `provider = 'manual'`.

### Add an MCP tool

Add it to the `mcp` export in `src/server/mcp.ts`. Run every call through
the Payload Local API as the caller (`overrideAccess: false`), check admin
for writes, re-read the doc after a write to report `syncStatus`, and
audit with `billing.plan.*` / `billing.coupon.*`. List it in
`docs/MCP.md` → Billing tools.

## Traps

- **Stripe prices are immutable.** A change to amount, currency, interval
  or interval count must create a new price and archive the old one (the
  adapter does it in `syncPlanToStripe`). Never call
  `stripe.prices.update` with a new amount. Coupons follow the same rule.
- **Providers write only through core services.** Adapters import from
  `@acme/mod-billing/server` (`recordSubscription`, `linkCustomer`, …) and
  never `.from("mod_billing_…").insert/update` themselves. Billing never
  imports an adapter; it calls them through `getModAdapters("billing")`.
- **Claim before side effects.** Guest invites, tag syncs and customer
  updates must run after `claimWebhookEvent` returns `claimed`, or a
  redelivery runs them twice. Release the claim (`ok = false`) on failure
  so the provider retries.
- **Stripe is web-only (golden rule #4).** Nothing in `src/native/` may
  take a payment. Native reads `mod_billing_entitlements` through
  `usePremium` and links out to `/pricing`. An in-app purchase adapter is a
  team decision (`docs/BILLING.md` §7–§8).
- **The service role is server-only (golden rule #2).**
  `createAdminClient()` lives in `src/server/admin-client.ts` and is
  imported from `./server` and `./payload` code only. The file has no
  `import "server-only"` line of its own, so nothing but review stops a
  client import: never import it from `src/web/`, `src/native/` or
  `src/index.ts`.
- **RLS stays read-only for clients.** Don't add insert/update policies to
  any `mod_billing_*` table. The SQL functions refuse `authenticated` and
  `anon`; keep that guard in every new function.
- **Pass the provider's event time.** `applySubscription(…, null)` always
  applies. Use `null` only for synchronous writes right after checkout or
  for staff grants; a webhook must pass `eventAt`, or an old delivery can
  roll a row back.
- **A workspace purchase still has a `user_id`.** It's the buyer, or the
  workspace owner for a grant. `user_id` cascades on profile delete, so
  deleting that person deletes the workspace's row too.
- **Skip the catalog hook on write-back.** A provider that saves ids back
  onto a plan must pass `context: { skipProviderSync: true }`, or the save
  re-enters `syncPlanWithProviders`.
- **Payload hooks: pass `req`.** Nested Local API calls inside a hook must
  pass `req` (CLAUDE.md → Conventions), or they can deadlock the save.
- **Tag renames orphan audiences.** Changing a tag template creates new
  tags and unlinks the old ones; notification audiences that store the old
  names stop matching.
- **Expand/contract.** The 1.x leftovers (`mod_billing_customers`,
  `stripe_event_at`, `mod_billing_claim_webhook_event`,
  `mod_billing_webhook_secret`, the CMS `stripeSubscriptionID` fields, the
  forwarded `/stripe/webhook` and `/cron/connect` routes) stay until a
  release that drops them with `-- dream:contract <why>`.
