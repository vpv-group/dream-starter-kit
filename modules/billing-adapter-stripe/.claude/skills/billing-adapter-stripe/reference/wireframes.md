# Stripe: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per
view. Labels are the visible text in the components; text in `{braces}`
comes from data.

The adapter has no pages, native screens or dashboard widgets of its own.
Its UI is the payment step inside billing's paywall and `/checkout`, and
three pieces of /admin. Billing's pages are drawn in
`modules/billing/.claude/skills/billing/reference/wireframes.md`.

## Payment form, paywall variant (`variant="paywall"`)

`src/web/payment-form.tsx`, rendered by billing's `PaywallModal` after the
buyer picks a wallet or card on the offer screen. Stripe.js and Elements
load lazily (`next/dynamic`).

Wallet chosen:

```
┌────────────────────────────────────────────────┐
│ ‹  Terms & Conditions                          │
│ {fineprint, e.g. "You'll be charged $19 today. │
│  Your subscription automatically renews…"}     │
│                                                │
│ [ ] Please check this box to indicate that you │
│     agree to the terms and conditions above,   │
│     including the Terms of Service and Privacy │
│     Policy.          (turns red if skipped)    │
│                                                │
│ [         Apple Pay / Google Pay           ]   │  ExpressCheckoutElement
│          Or pay with credit card               │
└────────────────────────────────────────────────┘
```

Card chosen:

```
┌────────────────────────────────────────────────┐
│ ‹  Terms & Conditions                          │
│ {fineprint}                                    │
│ [ ] Please check this box … Privacy Policy.    │
│ ┌────────────────────────────────────────────┐ │
│ │ Email  [ you@example.com              ]    │ │  LinkAuthenticationElement
│ │ ( Card | … )                               │ │  PaymentElement (tabs)
│ │ Card number [                         ]    │ │
│ │ Expiry [    ]  CVC [   ]  ZIP [     ]      │ │
│ └────────────────────────────────────────────┘ │
│        [ {Subscribe | Start free trial} ]      │  "Processing…" while busy
│          Use {Apple Pay} instead               │  back to wallet
└────────────────────────────────────────────────┘
```

## Payment form, checkout variant (`variant="checkout"`)

Inside billing's `/checkout` step 2:

```
┌────────────────────────────────────────────────┐
│ {error}                                        │
│ [         Apple Pay / Google Pay           ]   │  hidden if unavailable
│ ──────────── or pay with card ──────────────   │
│ ┌────────────────────────────────────────────┐ │
│ │ Email  [                              ]    │ │
│ │ Card number / Expiry / CVC / ZIP           │ │
│ └────────────────────────────────────────────┘ │
│ [ ] {fineprint}                                │
│ [         Purchase Subscription            ]   │
│ {Apple Pay} isn’t available here — pay with a  │
│ card above.                                    │
└────────────────────────────────────────────────┘
```

Hosted Checkout (setting "Send buyers to Stripe's hosted Checkout page"
on): only a button, `[ {cta} ]` → "Opening checkout…", then a redirect
to Stripe.

States instead of a form: "Checkout is unavailable right now." (config
failed), "Loading secure checkout…", "Payments aren’t set up yet." (no
publishable key or not ready), "This plan isn’t available for purchase
yet." (no `stripePriceId`).

## /admin: Modules → Billing → Stripe tab

`src/payload/settings.ts` (`defineAdapterSettings`, key `stripe`,
staff-only):

```
┌──────────────────────────────────────────────────────────────────────────┐
│  Pricing Page │ Tags │ Stripe                                            │
│ ─────────────────────────────────────────────────────────────────────────│
│ [x] Take payments with Stripe                                            │
│ [ ] Send buyers to Stripe's hosted Checkout page                         │
│ [x] Offer Apple Pay / Google Pay buttons                                 │
│ [x] Promotion code box                                                   │
│ [ ] Stripe Tax                                                           │
│ [ ] Always ask for a billing address                                     │
│ [ ] Ask for a phone number                                               │
└──────────────────────────────────────────────────────────────────────────┘
```

## /admin: Stripe connector panel (below Billing's settings)

`src/admin/index.tsx` (`AdminSettings`), built with Payload's components
and the kit's `kit-panel` classes. All actions call
`/api/mod/billing-adapter-stripe/admin/*` (CMS admins only).

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Stripe  [Connected|Onboarding|Own API Keys|Not Connected] [Test Mode]    │
│         [Switched Off]                                                   │
│ Takes web payments for billing: checkout, the customer portal, invoices  │
│ and the plan catalog.                                                    │
│                                                                          │
│ Connected via Meet Dream to {Acme Inc} ({acct_123}). Payments go         │
│ straight to this Stripe account.                                         │
│  (own keys: "Using STRIPE_SECRET_KEY from the environment …")            │
│  (none: "Connect with Stripe to start selling — no keys to copy. …")     │
│ ┌ Finish setting up Stripe. Stripe needs a few more details … ┐ (onb.)   │
│ └──────────────────────────────────────────────────────────────┘         │
│ [ Connect with Stripe ] [ Connect in Test Mode ]           (not connected)│
│ [ Finish Stripe Onboarding ]                               (onboarding)  │
│ [ Open Stripe Dashboard ] [ Test Connection ] [ Disconnect ] (connected) │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│ Webhook  [Registered | Managed by You | Not Registered]                  │
│ Stripe tells the app about purchases, renewals and cancellations here.   │
│ It's registered automatically every hour once Stripe is connected and    │
│ the site has a public https address.                                     │
│ Endpoint: {https://site/api/mod/billing-adapter-stripe/webhook}          │
│ Signing secret: {stored in Supabase Vault} · Last event: {type}, {when}  │
│ Stripe API: {error}                                                      │
│ [ Register Now ]                                                         │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│ Catalog                                                                  │
│ Billing plans and coupons are pushed to Stripe when you save them        │
│ (Commerce → Plans / Coupons; their Stripe tab shows the ids).            │
│ Plans: {3} synced, {1} failed · Coupons: {2} synced, {1} not synced yet  │
│ [ Sync Everything Now ]                                                  │
└──────────────────────────────────────────────────────────────────────────┘
```

Result banners: "Stripe answered — the connection works.",
"Disconnected from Stripe.", "Webhook registered.", "Skipped: the site
needs a public https address (use `stripe listen` locally).", "Skipped:
Stripe isn't connected.", or "Something went wrong. {error}". Without a
Meet Dream license the panel says "Connect with Stripe needs this site's
free Meet Dream license …".

## /admin: Stripe tab on Plans and Coupons

`src/payload/collection-tabs.ts`. Read-only, written by the sync.

```
Plan:   Details │ Pricing │ Subscriptions │ Stripe
        Created on save: a Stripe product, and a price (prices are
        immutable, so a new amount or interval makes a new price and
        archives the old one).
        Product             [ prod_…            ]
        Price               [ price_…           ]
        Intro Offer Coupon  [ {coupon id}       ]

Coupon: Coupon │ Redemptions │ Stripe
        Coupon              [ {coupon id}       ]
        Promotion Code ID   [ promo_…           ]
```

## /admin: Settings › Connections

`src/admin-server/index.ts` adds one line: "Stripe" with connected,
not connected, or error ("Stripe's settings couldn't be read.").
