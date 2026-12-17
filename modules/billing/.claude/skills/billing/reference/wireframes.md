# Billing: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Labels are the visible
text in the components. Widgets are drawn at the size they ship (1x1; one
grid cell is about 20 columns by 6 lines here). Text in `{braces}` comes
from data or settings.

## `/pricing`: public pricing page

`src/web-server/pricing-page.tsx` (RSC). Cards: the Free tier (if
`showFreeTier`), the featured plans (or every active plan by
`displayOrder`), then the Enterprise tier (if `showEnterpriseTier`). One
column on phones, two from `sm`, three from `lg`. `?workspace=<id>` is
passed on to `/checkout`.

```
┌──────────────────────────────────────────────────────────────────────────┐
│                               {Pricing}                                  │
│                {Start free. Upgrade when you're ready.}                  │
│                                                                          │
│ ┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐│
│ │ {Free}               │ │ {Plan name} [{badge}]│ │ {Enterprise}         ││
│ │ {description}        │ │ {description}        │ │ {description}        ││
│ │                      │ │                      │ │                      ││
│ │ $0                   │ │ {$1} /mo             │ │ Custom               ││
│ │                      │ │ then {$19}/mo        │ │                      ││
│ │ [ {Get started} ]    │ │ [ Continue ]         │ │ [ {Contact sales} ]  ││
│ │ ✓ {feature}          │ │ ✓ {feature}          │ │ ✓ {feature}          ││
│ │ ✓ {feature}          │ │ ○ {not included}     │ │ ✓ {feature}          ││
│ └──────────────────────┘ └──────────────────────┘ └──────────────────────┘│
│                                                                          │
│                          {disclaimer fine print}                         │
└──────────────────────────────────────────────────────────────────────────┘
```

- A highlighted plan gets a primary border and a filled Continue button.
- "then …" shows only when the plan has an intro offer.
- Free links to `freeTier.link` (default `/sign-up`); Enterprise to
  `enterpriseTier.link` (default `mailto:sales@example.com`).
- Continue → `/checkout?plan=<id>[&workspace=<id>]`.

## `/checkout`: two-step checkout

`src/web-server/checkout-page.tsx` loads the plan and redirects first:
no `?plan` or an inactive plan → `/pricing`; `?workspace=` the viewer
doesn't administer → `/billing`; a signed-in member who already has
premium (personal checkout) → `/billing`. Then `CheckoutFlow`
(`src/web/checkout/checkout-flow.tsx`).

Desktop (`lg`, two columns):

```
┌──────────────────────────────────────────────────────────────────────────┐
│                         Subscribe and Save                               │
│                              Checkout                                    │
│     Billed to the {Acme} workspace — every member gets the plan.         │
│                                                                          │
│ ┌────────────────────────────────────────────┐ ┌───────────────────────┐ │
│ │ (1) Account                                │ │ {Plan name}  {$19}/mo │ │
│ │   ┌──────────────────────────────────────┐ │ │ {priceLine}           │ │
│ │   │ host "auth-flow" component           │ │ │───────────────────────│ │
│ │   │ (fallback: [ Sign in to continue ])  │ │ │ {description}         │ │
│ │   └──────────────────────────────────────┘ │ │ What you get:         │ │
│ └────────────────────────────────────────────┘ │ ✓ {feature}           │ │
│ ┌────────────────────────────────────────────┐ │ ✓ {feature}           │ │
│ │ (2) Payment            (dimmed until (1))  │ └───────────────────────┘ │
│ └────────────────────────────────────────────┘ ┌───────────────────────┐ │
│                                                │ ★★★★★                 │ │
│                                                │ "{review body}"       │ │
│                                                │ (AB) {author}         │ │
│                                                │      {author title}   │ │
│                                                └───────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

After sign-in, step 1 collapses and step 2 shows the provider's
`PaymentForm` (variant `checkout`, CTA "Purchase Subscription"):

```
┌────────────────────────────────────────────┐
│ (✓) Account           {email}   [✎]        │  ✎ = "Edit account" (signs out)
└────────────────────────────────────────────┘
┌────────────────────────────────────────────┐
│ (2) Payment                                │
│   provider.PaymentForm                     │
│   (Stripe: wallets, card, terms checkbox,  │
│    [ Purchase Subscription ])              │
│   no provider: "Purchases aren’t available │
│   right now."                              │
└────────────────────────────────────────────┘
```

Paid, then the optional annual upsell (only for a recurring, non-yearly
plan when another active yearly plan exists):

```
┌────────────────────────────────────────────┐ ┌────────────────────────────┐
│ (✓) Payment                                │ │ (✓) Payment                │
│                   (✓)                      │ │  Upgrade to Annual Access  │
│              You're in.                    │ │  {priceLine}               │
│        Your subscription is active.        │ │  {savingsLine}             │
│ [              Continue                  ] │ │ [ Switch to Annual ]       │
└────────────────────────────────────────────┘ │       Maybe later          │
                                               └────────────────────────────┘
```

Continue / Maybe later → `/a?checkout=success`, or
`/billing?account=org:<id>&checkout=success` for a workspace purchase.
Mobile stacks the right column under the steps.

## `/checkout/return`: hosted Checkout landing

`src/web-server/checkout-return-page.tsx`. Stripe's hosted Checkout returns
here. Any session (including an anonymous one) redirects to
`/a?checkout=success`. With no session:

```
┌──────────────────────────────────────────────┐
│ Payment received 🎉                          │
│ Check your email to finish setting up your   │
│ account.                                     │
│                                              │
│ We've sent a confirmation link to the email  │
│ you used at checkout. Click it to set your   │
│ password — you'll then land on your          │
│ dashboard as a paid subscriber.              │
│                                              │
│ Already have an account? Sign in and your    │
│ subscription will be waiting.                │
│ [            Back to home            ]       │
└──────────────────────────────────────────────┘
```

## `/billing`: your billing

`src/web/billing-page.tsx`. Reached from the user menu (no sidebar item).
`?account=me | org:<id> | user:<id>` picks the account.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Billing                                                                  │
│ Billing account for [ {you@example.com} ▾ ]                              │
│                                                                          │
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ Current plan                                                         │ │
│ │ {Plan name | Free}                                                   │ │
│ │ [active]  [Complimentary until {date}]                               │ │
│ │                                                                      │ │
│ │ [ Change or cancel plan ]  [ View plans ]                            │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ Invoices                                                             │ │
│ │ Your past payments.                                                  │ │
│ │ {INV-0001}                              {$19.00}   View              │ │
│ │ {date · status}                                                      │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

- No active plan, or a staff grant (store `promotional`): the first button
  is `[ Upgrade ]` → `/pricing` (or `/pricing?workspace=<id>`).
- A workspace you administer: "Workspace plan — every member gets it" and
  "The workspace's past payments."
- The badge reads "canceling" when `cancel_at_period_end` is set.
- Empty invoices: "No invoices yet."; loading: "Loading…".
- An `org:`/`user:` account you don't manage and you're not staff:
  "You don’t manage billing for this account."

A provided grant (a staff grant whose note starts `Provided by <name>: `,
`src/provided-grant.ts`) replaces the plan card's contents and drops the
Invoices card:

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ Current plan                                                         │ │
│ │ {Plan name}: included with your {name} plan                          │ │
│ │ Until {date}                         (no line when open-ended)       │ │
│ │                                                                      │ │
│ │ [ View plans ]                                                       │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

- The account also pays for a plan here (a provided grant sorted first):
  the card adds "You also pay for {Plan name} here." (a workspace: "This
  workspace also pays for …"), `[ Change or cancel plan ]` comes back before
  `[ View plans ]`, and the Invoices card stays.
- Only a provided grant, but there are past invoices: the Invoices card
  stays, with no change/cancel button.

Staff on their own (Personal) billing also get **Granted plans**
(`src/web/grants-list.tsx`, `GET /admin/grants`) below it:

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Granted plans               [ All grants ({n}) ▾ ] [ In effect ▾ ]       │
│ Staff only. No-charge plans, newest first.                               │
│ {n} grants · {name}: {n} · {name}: {n}                                   │
│ {dana@example.com | Workspace name}                                      │
│ {Plan} · Until {date} | No end date  [expired] [Provided by {name}] Open │
│ {…}                                    [Staff grant]               Open  │
│                                               [ Previous ] [ Next ]      │
└──────────────────────────────────────────────────────────────────────────┘
```

- "Provided by" filter: "All grants ({total})", then
  "Provided by {name} ({count})" per provider. Status: "In effect" /
  "All statuses" (ended grants show a status badge: expired, canceled).
- 25 a page; Previous/Next only when there's more than one page.
- Empty: "No grants."; loading: "Loading grants…".
- Open → that account's support view.

The account switcher (`src/web/account-switcher.tsx`):

```
[ {label} ▾ ]
┌────────────────────────────────────┐
│ Billing account                    │
│ 👤 Personal                      ✓ │
│    {you@example.com}               │
│ ────────────────────────────────── │
│ Workspaces                         │  only workspaces where you're
│ 🏢 {Acme}                          │  owner or admin
│ ────────────────────────────────── │
│ 🛟 Find an account… (staff)        │  staff only
└────────────────────────────────────┘
```

"Find an account…" opens a command dialog:

```
┌─────────────────────────────────────────────────────┐
│ Find an account                                     │
│ Search people by email or name, and workspaces by   │
│ name.                                               │
│ ┌─────────────────────────────────────────────────┐ │
│ │ Email, name or workspace…                       │ │
│ └─────────────────────────────────────────────────┘ │
│ Accounts and workspaces                             │
│ 🏢 {Acme Corp}                                      │
│    {/acme}                                          │
│ 👤 {Dana Whitfield}                                 │
│    {dana@example.com}                               │
│ (empty: "Type at least 2 characters." /             │
│  "Searching…" / "No accounts found.")               │
└─────────────────────────────────────────────────────┘
```

## `/billing?account=user:<id>|org:<id>`: staff support view

`src/web/support-view.tsx`. The switcher label ends in "(staff view)".

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Billing                                                                  │
│ Billing account for [ {Acme Corp} (staff view) ▾ ]                       │
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ 🛟 Staff view — read-only                                            │ │
│ │ You’re seeing this workspace’s billing as staff. Paid subscriptions  │ │
│ │ are managed in the payment provider; here you can only grant, extend │ │
│ │ or revoke no-charge plans. Views and changes are audited.            │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ Workspace                                                            │ │
│ │ {Acme Corp}                                                          │ │
│ │ {12} members · owner {owner@acme.com}                                │ │
│ │ Current plan: [{Pro} (granted)]                                      │ │
│ │ Stripe customer: {cus_123}  Open in Stripe ↗                         │ │
│ │ Workspaces: [ {Acme} · {admin} ]          (person view only)         │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ Plans and purchases                                  [ Grant a plan ]│ │
│ │ Everything this workspace bought or was granted, newest first.       │ │
│ │ ──────────────────────────────────────────────────────────────────── │ │
│ │ {Pro}                                    [active] [Extend] [Revoke]  │ │
│ │ Granted by staff · since {date} · until {date}                       │ │
│ │ "{note}"                                                             │ │
│ │ ──────────────────────────────────────────────────────────────────── │ │
│ │ {Monthly}                                [canceled]                  │ │
│ │ stripe · since {date} · renews/ends {date}                           │ │
│ │ (none: "No purchases yet.")                                          │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ Invoices                                                             │ │
│ │ From every payment provider.                                         │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

Grant form (inline, after "Grant a plan" or "Extend"):

```
┌────────────────────────────────────────────┬───────────────────┐
│ Plan                                       │ Until (optional)  │
│ [ {Choose a plan} ▾ ]                      │ [ mm/dd/yyyy ]    │
├────────────────────────────────────────────┴───────────────────┤
│ Why (shown to staff only)                                      │
│ [ e.g. Partner account, support credit for the March outage ]  │
│ [ Grant plan (no charge) | Update grant ]   Cancel             │
│ (no plans: "No active plans yet — add one under Commerce →     │
│  Billing Plans.")                                              │
└────────────────────────────────────────────────────────────────┘
```

Loading: "Loading account…". Error: "Couldn’t open this account".

## `premium-content` slot: paywall on a premium post

`PremiumContent` → `PaywallProvider` + `PremiumGate`
(`src/web/paywall/`). Entitled viewers (or while loading) see the body
as is. Everyone else sees it blurred with a dock:

```
┌──────────────────────────────────────────────────────────────────────────┐
│ {post body, blurred, aria-hidden}                                        │
│ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
│ ░░░░░░░░░░░░░░░░░░░░░░ (fade) ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
│     ┌────────────────────────────────────────────────────────────┐       │
│     │ Get unlimited access for just {$1} your first {month}      │       │
│     │ {plan description, or "Unlock this premium content and     │       │
│     │  everything else included with your membership."}          │       │
│     │ [            Apple Pay | G Pay             ]               │       │
│     │            Or pay with credit card                         │       │
│     │ ────────────────────────────────────────────────────────── │       │
│     │ Sign In · Terms of Service · Privacy Policy                │       │
│     └────────────────────────────────────────────────────────────┘       │
└──────────────────────────────────────────────────────────────────────────┘
```

Tapping a pay option opens `PaywallModal` (sheet on phones, dialog on
desktop) at the provider's form (variant `paywall`): the Stripe terms
screen ("Terms & Conditions", consent checkbox, wallet or card,
`[ Subscribe ]`). Then one of:

```
┌──────────────────────────┐ ┌──────────────────────────┐ ┌────────────────┐
│ ✕                        │ │ ✕                        │ │ ✕              │
│           ✓              │ │           ✉              │ │ Upgrade to     │
│       You're in.         │ │    Check your email      │ │ Annual Access  │
│ Premium access unlocked. │ │ If you have an account,  │ │ {priceLine}    │
│     [ Continue ]         │ │ we have sent a login     │ │ {savingsLine}  │
│                          │ │ link to {email}.         │ │ • {benefit}    │
│                          │ │       [ Done ]           │ │[Switch to      │
│                          │ │                          │ │ Annual]        │
│                          │ │                          │ │  Maybe later   │
└──────────────────────────┘ └──────────────────────────┘ └────────────────┘
```

Headline variants (`src/paywall-copy.ts`): "Start your {N}-day free
trial" (trial plan), "Get unlimited access for {$19}/mo" (plain), "Get
unlimited access" (no plan). With no payment provider the body reads
"Purchases aren’t available right now." and only "Maybe later" shows.

## Native: `/a/billing` pricing screen

`src/native/pricing-screen.tsx`. Menu item "Pricing". Read-only; no
purchase in the app (golden rule #4).

```
┌──────────────────────────────┐
│ Pricing                      │
├──────────────────────────────┤
│ You're on the Free plan.     │
│ (or "You're on a paid plan   │
│  🎉")                        │
│ ┌──────────────────────────┐ │
│ │ {Plan name}      {badge} │ │
│ │ {$19}/mo                 │ │
│ │ {description}            │ │
│ │ • {feature}              │ │
│ │ • {feature}              │ │
│ └──────────────────────────┘ │
│ Loading plans…               │
│ [   Subscribe on the web   ] │  opens {EXPO_PUBLIC_API_URL}/pricing
│ Payments are handled         │
│ securely on the web.         │
└──────────────────────────────┘
```

## Widget: Plan (web, `/a` dashboard)

1x1. `src/web/billing-widget.tsx`. Shows a toast on
`?checkout=success` ("Subscription active — welcome to Pro!") or
`?checkout=cancelled` ("Checkout cancelled.").

```
┌──────────────────┐   ┌──────────────────┐
│ Plan             │   │ Plan             │
│ Free             │   │ Pro              │
│                  │   │                  │
│     [ Upgrade ]  │   │ [Manage billing] │
└──────────────────┘   └──────────────────┘
  → /pricing              → /billing
```

## Widget: Plan (native home)

1x1. `src/native/billing-widget.tsx`. The whole card is a button to
`/a/billing`.

```
┌──────────────────┐   ┌──────────────────┐
│ Plan             │   │ Plan             │
│ Free — see plans │   │ Pro 🎉           │
│                  │   │                  │
└──────────────────┘   └──────────────────┘
```

## /admin: Modules → Billing

Billing's settings global (`src/payload/settings.ts`) has two tabs; each
installed provider adds its own (Stripe: "Stripe", see the adapter's
wireframes). Billing's own panel (`src/admin/index.tsx`) shows only when
buyers can't pay; the providers' panels follow it.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Billing                                                       [ Save ]   │
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ No payment provider installed. Plans and pricing work, but nobody    │ │
│ │ can pay … Add the Stripe one with pnpm mod add billing-adapter-stripe│ │
│ │ (or "No payment provider is connected yet. Stripe is installed but   │ │
│ │  not set up … Connect one below.")                                   │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
│  Pricing Page │ Tags │ Stripe                                            │
│ ─────────────────────────────────────────────────────────────────────────│
│ Pricing Page:                                                            │
│  Heading [Pricing            ]   [x] Show Free tier                      │
│  Subheading [Start free. Upgrade when you're ready.            ]         │
│  Billing Toggle Default (•) Monthly ( ) Annual  (unused, see gaps)       │
│  Featured Plans [ {plan} × ] [ {plan} × ] (max 3)                        │
│  Free Tier Card: Name · Description · CTA Label · Link · Features        │
│  [x] Show Enterprise tier                                                │
│  Enterprise Tier Card: Name · Description · CTA Label · Link · Features  │
│  Featured Review [ {approved review} ▾ ]                                 │
│  Disclaimer [                                                  ]         │
│                                                                          │
│ Tags:                                                                    │
│  [x] Sync billing tags                                                   │
│  Plan          [x] enabled  Template [{plan}                  ]          │
│  Status        [x] enabled  Template [{status}                ]          │
│  Billing Cycle [x] enabled  Template [Billing cycle: {cycle}  ]          │
│  Store         [x] enabled  Template [Store: {store}          ]          │
│  [ ] Re-sync every member's billing tags on save                         │
│  Last Resync  {Re-synced 42 members at …}                                │
│                                                                          │
│ ┌ Stripe connector panel (billing-adapter-stripe) ─────────────────────┐ │
│ └──────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

## /admin: Commerce → Plans (edit)

Tabs Details · Pricing · Subscriptions · Stripe. Sidebar: Entitlement,
Skip Sync, Sync Status, Sync Error, Last Synced At. Billing's pieces
(`src/admin/plan-actions.tsx`, `commerce-actions.tsx`):

```
Price (in cents) [ 1900 ]
Was 999 ($9.99). Saving creates a new price with your payment providers.

[ Save ]  ⋯ → Resync with Payment Providers

┌───────────────────────────────────────────────────────────────┐
│ Create a new price?                                           │
│ You changed the price and interval. Saving creates a new      │
│ price with your payment providers and stops selling the old   │
│ one. Existing subscribers keep their current price.           │
│                              [ Cancel ]  [ Save New Price ]   │
└───────────────────────────────────────────────────────────────┘
```

Resync toasts: "Plan synced with your payment providers." / the sync
error / "No payment provider is connected, so nothing was synced."

## /admin: Commerce → Subscriptions and Users

- Subscriptions list: list stats above it (Active · Trialing · Canceling ·
  Past Due), a past-due count pill in the sidebar, an Amount column
  (`MoneyCell`). Edit page: `[ Manage in Billing ]` (→
  `/billing?account=user:<id>`) and ⋯ "Open in Stripe" for Stripe rows.
- Coupons list: the Code column with a copy button. Coupon edit page:
  Coupon · Redemptions · Stripe tabs.
- Users edit page: a "Subscriptions" tab with `[ Manage in Billing ]` and
  the member's subscriptions.

## /admin Home: stats, card, alerts, setup steps

`src/admin-server/index.ts`.

```
┌──────────────────────┐ ┌──────────────────────┐
│ Active Subscriptions │ │ Monthly Revenue      │
│ {128}                │ │ {$2,431}             │
│ +{5} in 7 days       │ │ At list prices       │
└──────────────────────┘ └──────────────────────┘

┌──────────────────────────────────────┐
│ Billing                              │
│ {3} plans · {128} active             │
│ {2} subscriptions past due   (warn)  │
│ Payments connected | No payment      │
│ provider connected                   │
│                  [ Billing Settings ]│
└──────────────────────────────────────┘
```

- Alerts: "{n} subscriptions are past due" (Review) and "{n} plans didn't
  sync to your payment provider" (Fix).
- Setup steps: "Connect Stripe" (Connect) and "Create a plan" (Create).
