# Dream Starter Kit — Architecture

> One monorepo → a **Next.js web app** and an **Expo (iOS + Android) app** that
> share **one Supabase backend**. This document explains how the pieces fit
> together, as the kit is actually built.
>
> **License:** Apache-2.0 — see [`LICENSE`](../LICENSE) and [`NOTICE`](../NOTICE).
> **Data model:** see [`ERD.md`](./ERD.md). **CMS collections & fields:** [`CMS.md`](./CMS.md).
> **Conventions & recipes:** [`CLAUDE.md`](../CLAUDE.md).

---

## 1. What this is (in plain terms)

A founder clones this repo and gets a working product skeleton for web **and**
mobile that already handles the boring-but-essential parts: sign-up/login,
a database with per-user security, subscriptions, an AI assistant, push
notifications, and a **content/marketing CMS**. You add your own features and ship.

Two ideas make it maintainable:

1. **Write shared logic once.** Validation, data access, and feature logic live
   in `packages/` and are used by both the web and mobile apps. The apps
   themselves are thin — mostly screens and platform UI.
2. **Security lives in the database.** Every table enforces "you can only see and
   change your own rows" with Postgres **Row-Level Security (RLS)** — not in app
   code that's easy to get wrong.

---

## 2. Stack at a glance

| Layer                        | Choice                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| Monorepo / build             | Turborepo + pnpm (one catalog pins every version)                                               |
| Web app                      | Next.js (App Router) + shadcn/ui + Tailwind CSS                                                 |
| Mobile app                   | Expo + Expo Router + react-native-reusables + NativeWind                                        |
| Backend                      | Supabase — Postgres, Auth, Storage, Edge Functions (Deno)                                       |
| Authorization                | Postgres **Row-Level Security** on every app table                                              |
| Data layer                   | `@supabase/supabase-js` typed client + react-query hooks                                        |
| Content / CMS                | **Payload CMS v3** (web/server only) — own `cms` schema, admin at `/admin`, REST at `/cms-api`  |
| Payments                     | Billing core module + payment-provider adapters; Stripe (web) with one self-registering webhook |
| AI                           | Vercel AI SDK v6 through the **Vercel AI Gateway** (Claude default)                             |
| Remote MCP                   | `@acme/mcp` server at `/mcp` — OAuth 2.1 (Supabase login), staff-only                           |
| Mobile build / submit / push | Expo EAS + Expo Push                                                                            |
| Web hosting                  | Vercel                                                                                          |

---

## 3. Repository structure

```
dream-starter-kit/
├─ apps/
│  ├─ nextjs/                # web — Next.js App Router (thin entry point)
│  │  └─ src/
│  │     ├─ app/(frontend)/(public)/   # public CMS pages (RSC via Payload Local API)
│  │     ├─ app/(payload)/             # Payload admin (/admin) + REST (/cms-api)
│  │     ├─ app/(mcp)/ + app/.well-known/  # remote MCP server (/mcp) + OAuth (/oauth/*, discovery)
│  │     ├─ payload/                   # Payload collections, access-control, seed
│  │     └─ payload.config.ts          # Payload config (collections, db, S3 storage)
│  └─ expo/                  # mobile — Expo Router → iOS + Android (thin entry point)
├─ packages/
│  ├─ api/                   # Supabase client, generated DB types, session provider
│  ├─ app/                   # shared features: zod validators, react-query hooks, pure logic
│  ├─ cms/                   # Payload content TYPES ONLY (generated; safe to import on mobile)
│  ├─ mcp/                   # remote MCP server: OAuth 2.1 + CMS/notification tools + dispatch (server-only)
│  ├─ ui/                    # shared UI tokens/primitives + theme/toast
│  └─ config/                # zod env schema + constants (DEFAULT_AI_MODEL, PLANS, rate limit)
├─ supabase/
│  ├─ migrations/            # SQL schema + RLS policies (implements ERD.md) — ships as ONE baseline migration
│  ├─ payload/               # 00_cms_role.sql — provisions the `cms` schema + payload_cms role
│  ├─ functions/             # module edge functions only (the kit itself ships none)
│  ─ (modules/<slug>/ vendor their own supabase/ + src/; `pnpm mod sync`
│     materializes migrations/functions here — see docs/MODULES.md)
│  ├─ seed.sql               # ships EMPTY (first signup becomes the founder); add your own demo rows
│  └─ config.toml            # local stack + auth configuration
├─ tooling/                  # eslint, prettier, tailwind, tsconfig, rls-tests, web-e2e, CI setup, scripts
├─ .github/workflows/        # CI: lint, format, typecheck, test, license, integration
├─ docs/                     # ARCHITECTURE.md (this file), ERD.md
└─ CLAUDE.md · README.md · CONTRIBUTING.md · NOTICE · LICENSE
```

**The rule that keeps it clean:** anything cross-platform lives in `packages/`;
the two `apps/` stay thin.

---

## 4. How the pieces fit

### 4.1 Monorepo & build

Turborepo orchestrates the apps and packages; pnpm manages dependencies, with a
single **catalog** (in `pnpm-workspace.yaml`) so the web and mobile apps never
drift onto different versions of React, Supabase, etc. The scaffold was
originally generated from `create-t3-turbo` and then had its backend swapped to
Supabase; it is kept as a one-time snapshot (see [§7](#7-licensing) / `NOTICE`).

### 4.2 Web app — Next.js (App Router)

The landing page, public content pages, auth pages, the signed-in app home (`/a`), the
paywall, the AI chat, and the server API routes (AI proxy, Stripe checkout/portal,
push test). UI is built from **shadcn/ui** components (Radix + Tailwind) copied
into `apps/nextjs/src/components/ui`.

Because the web app also mounts Payload, the routes are split into **two root
layouts** under `app/`: a `(frontend)` group (the app + public pages, with the
shared providers/theme) and a `(payload)` group (the admin UI + REST API, which
own their own HTML shell). There is therefore **no top-level `app/layout.tsx`**;
route handlers (`app/api/*`, `app/auth/callback`) and metadata files (`robots.ts`,
`sitemap.ts`) stay at the top level. See [§4.10](#410-content--payload-cms).

### 4.3 Mobile app — Expo + Expo Router

The iOS/Android app. File-based routing mirrors the web (`(auth)` and `(app)`
route groups). UI uses **react-native-reusables** (the shadcn philosophy for
React Native) styled with **NativeWind**, so web and native look consistent.
Built and shipped with EAS ([§4.11](#411-build--ship)).

### 4.4 Shared packages — the reusable core

- **`@acme/api`** — the typed Supabase client, generated database types, the
  session provider, and the react-query query client. The single way the apps
  talk to the backend.
- **`@acme/app`** — cross-platform feature code: zod validators, react-query
  hooks (`useReminders`, `useChat`, `useNotifications`, the `usePosts`/`useEvents`/…
  content hooks, …), and pure helper logic. This is where most features live; both
  apps import from here.
- **`@acme/cms`** — Payload's **generated content types only** (no Payload runtime),
  so the Expo app can type its REST content reads without bundling the CMS.
- **`@acme/ui`** — shared design tokens, the theme provider, toasts, and the
  `cn` class helper.
- **`@acme/config`** — the zod environment schema and shared constants
  (`DEFAULT_AI_MODEL`, the `PLANS` pricing, AI token cap, the rate-limit window).

> The package scope is `@acme/*`, inherited from the scaffold. It's renameable
> (see the README) — but rename once, before building features.

### 4.5 Backend — Supabase

One Supabase project provides Postgres, **Supabase Auth** (email/password, magic
link, Google & Apple OAuth), Storage, and **Edge Functions** (Deno). Email
**confirmations are on** (locally too, matching hosted defaults): sign-up routes
to `/check-email`, completed by the emailed link (`/confirm-email` verifies the
`token_hash`, then `/welcome` routes founder → `/cms-setup`, others →
`/a`) or by typing the emailed 6-digit code (`verifyOtp`). Both kit email
templates link via `token_hash` pages rather than GoTrue redirect links, so
re-sent emails, cross-browser opens, and prefetch-happy mail scanners all work.
The schema
and the canonical security pattern live in [`ERD.md`](./ERD.md) and are applied
by the SQL files in `supabase/migrations/`. The kit ships the whole base schema
as a **single baseline migration** (`20260609000001_initial.sql` — identity,
orgs, billing, engagement, files/storage, chat, CMS staff flag); your features
extend it with **new** migrations (append-only — never edit a shipped one).

The kit ships no edge functions. Server-side work that needs the service-role
key runs in the Next.js app:

- **Stripe webhook** — the Stripe adapter's
  `POST /api/mod/billing-adapter-stripe/webhook` verifies signatures and records
  purchases through billing's core services (§4.7).
- **Account deletion** — `POST /api/account/delete` verifies the caller, queues
  the erasure job, has billing's payment providers set live subscriptions to
  end with their period (`modServices.billing.beginAccountDelete`), deletes the
  auth user (the database cascades clean-up), then cancels them at once. If
  the deletion fails, the subscriptions are put back as they were. The last
  Owner is refused.
- **Scheduled work** — Supabase Cron (pg_cron + pg_net) calls the app's Payload
  Jobs Queue and module cron routes, with a secret kept in Supabase Vault; SQL
  retention runs inside the database (`private.run_housekeeping()`).

Modules may still ship their own edge functions.

### 4.6 Security model (the non-negotiables)

This is the part a founder most needs to get right, so it's enforced structurally:

- **RLS on every app table.** Authorization is in Postgres, not app code. Every
  table in the `public` schema has an owner (`user_id`, or reachable through
  `memberships`) and policies that scope rows to the signed-in user (`auth.uid()`).
  A bug in app code cannot leak another user's data. There's an automated test
  (`pnpm test:rls`) that proves one user can't read or write another's rows. _(The
  one deliberate exception is Payload's `cms` schema, which is governed by Payload's
  own access-control instead — see [§4.10](#410-content--payload-cms).)_
- **The service-role key is server-only.** It bypasses RLS and appears _only_ in
  edge functions / server code — never in the web client or the mobile bundle.
- **Secrets go through a zod env schema.** Every variable is validated on boot
  (`packages/config` + each app's `env.ts`); the app fails loudly if one is
  missing. `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` are public (compiled into the
  client) and hold only anon/publishable values; everything else is server-only.

### 4.7 Payments — billing core + payment providers (Stripe on the web)

Billing is a **provider-neutral core module** (`modules/billing`); payment
providers are **adapter modules** that plug into it (`billing-adapter-stripe`
ships preinstalled). Reference: docs/BILLING.md; Stripe setup: docs/STRIPE.md.

The catalog is **authored in Payload** (Commerce → Billing Plans/Coupons), not a
provider's dashboard. Saving a plan or coupon runs billing's catalog hook, which
hands it to each provider (`syncPlan`/`syncCoupon`): Stripe creates the product
and, since Stripe prices are immutable, a **new price archiving the old** on any
amount change (a per-doc `skipSync` opts out; failures are recorded on the doc,
never failing the save). The provider ids live on the plan's **Stripe** tab.

Purchases land in billing's **provider-neutral ledger** (`public.mod_billing_*`,
every row carries `provider`, `store`, `kind`, `plan_id`, `entitlement`), the
source of truth RLS clients read. Entitlements come from the
`mod_billing_entitlements` view, whatever sold them — `usePremium` on web and
native, and billing's `getViewerEntitlement` service on the server (premium
fields are stripped server-side before they reach the client). Providers write
only through billing's core services; billing calls out to them through the
module adapter registry and never imports them.

**Stripe → app** is one signature-verified webhook,
`POST /api/mod/billing-adapter-stripe/webhook`. It claims event ids (replays and
concurrent redeliveries are no-ops), skips events older than the stored state
(out-of-order safe), syncs the buyer's billing tags and projects subscriptions
into the read-only CMS **`subscriptions`** collection. The adapter registers the
endpoint through the Stripe API and keeps its secret in Supabase Vault. Stripe is
connected with **"Connect with Stripe"** (OAuth brokered by meetdream.com — the
site stores no Stripe secret) or your own `STRIPE_SECRET_KEY`, which wins.

Defaults: Example Monthly ($9.99/mo), Annual ($99.99/yr, 7-day trial) and Lifetime
($399 one-time). Purchases happen on the **web**: on-site (the paywall and
`/checkout`, rendering the provider's payment form — Stripe Elements with
Apple/Google Pay) or on Stripe's hosted Checkout, with guest checkout that
provisions the account post-payment; `/billing` is the self-serve hub (provider
portal, invoices). Intro offers use a `duration:once` coupon.

The mobile apps stay free to download and unlock premium by reading billing's
entitlements (RLS read-own) — **no in-app purchase today**. Selling digital goods
_inside_ the iOS/Android apps needs the stores' billing; billing is ready for an
in-app purchase provider as another adapter (docs/BILLING.md §7, RevenueCat) —
a team decision (golden rule #4).

### 4.8 AI assistant — Vercel AI SDK via the AI Gateway

AI calls go through the `ai` package to the **Vercel AI Gateway** — one endpoint
that fronts many providers, so there are no per-provider keys to manage (on
Vercel, a credential is injected automatically; locally you set
`AI_GATEWAY_API_KEY`). The default model is **Claude**, set once as
`DEFAULT_AI_MODEL` in `packages/config` and swappable in one line.

The chat route (`apps/nextjs/src/app/api/chat`) is **authenticated**,
**rate-limited per user**, and **token-capped**, and it never exposes the gateway
key to clients. Conversations persist in the `chat_threads` / `chat_messages`
tables. The mobile app calls the same route.

**Image generation** uses the same gateway. Saving an image-enabled Payload doc
with an `imagePrompt` (or calling the MCP `generate_media` tool) renders the
missing images server-side via `gateway.imageModel(...)` +
`experimental_generateImage`, normalizes them with `sharp`, and stores each as a
Media doc — attached in the same write. The renderer
(`apps/nextjs/src/lib/image-generation.ts`, server-only) is generic over a
caller-supplied set of formats (presets in `lib/image-formats.ts`); a Payload
field helper + `beforeChange` hook factory
(`payload/fields/generated-images.ts`, `payload/hooks/generate-images.ts`) make
opting a collection in a one-liner; and the `image-generation-settings` global
(model/system-prompt/kill-switch, resolved global → env → `@acme/config` default)
governs it. The image model slug lives only in `@acme/config`
(`DEFAULT_IMAGE_MODEL` / `IMAGE_GENERATION_MODELS`, golden rule #5). Generation
is gated: it needs configured S3 storage (checked first, so a misconfigured
deploy spends nothing) and the gateway; the `generate_media` tool is staff-only
and bounded to one image per call. Storage credentials resolve via
`lib/s3-config.ts` (dedicated S3 keys, or Supabase session-token mode deriving
the endpoint + region — zero S3-specific env on a Vercel↔Supabase deploy).

### 4.9 Engagement — notifications, reminders, push

In-app notifications and reminders are ordinary RLS-protected tables with shared
hooks and web + native screens. The native app registers an Expo push token; the
reminders module's cron route (`/api/mod/reminders/cron/process`, called by
Supabase Cron) claims due reminders and sends notifications + push. A web notification bell and a native header bell
surface unread items.

### 4.10 Content — Payload CMS

Content AND member-engagement data are managed by **Payload CMS v3 (MIT)** — the
kit's **second backend**, deliberately kept separate from the Supabase app data.
The registry spans these groups of data (the `/admin` sidebar arranges them
into sections; see `docs/CMS.md` → Admin sidebar):

- **Content** — `posts` (the blog), `videos` (16:9 + vertical shorts), `audio`
  (podcast episodes as an upload collection, with RSS fields + tokenized private
  feeds via `feed-tokens`), `photos` (upload collection), `series` (shows /
  albums / playlists / drip **courses**, with `lessons` + `enrollments`),
  `locations`, `events`, and the `categories` / `tags` / `tag-groups` taxonomy.
  Content collections share folders (one cross-collection tree), soft delete
  (trash), drafts + scheduled publish, SEO metadata and `accessLevel` gating
  (public / members / premium).
- **Community** — `space-groups` (nested) → `community-spaces` →
  `community-posts`, with one `comments` system (threaded, gated per document
  by `commentsEnabled`) and a `reports` moderation queue.
- **People** — the single `users` collection (see SSO below),
  `feed-tokens`, `enrollments` and `reviews`. (Favorites are **not** a CMS
  collection — they live in the RLS table `public.content_favorites`, §identity.)
- **Commerce** — `plans`, `coupons` and the webhook-written `subscriptions`
  list (§4.7), owned by the billing module.
- **Marketing** — block-based `pages`, the app's welcome slides (`onboarding`), `banners`,
  `notifications`, and the Form Builder plugin's `forms`/`form-submissions`.

Globals: `site-settings`, `theme-settings` and `profile-fields` (admin-defined
custom member fields validated into `users.customFields`); module settings —
e.g. billing's pricing page, billing tags and Stripe options — live on each
module's page (Modules → …). Plugins: SEO, Nested Docs (categories / pages /
space-groups) and Form Builder.

Access control is **role-based**: `users.roles` is a multi-select of
`admin | editor | author | member`. Staff (admin/editor, plus author for the
panel) get the admin UI; every app signup is mirrored in as a `member` by
`ensureCmsUser` (`lib/cms/mirror-user.ts`) so `cms.users` lists **all** users, not
just the staff the SSO bridge JIT-provisions. The mirror runs everywhere a session
can first appear — the server auth routes `/welcome` + `/auth/callback`, the
`/confirm-email` page, the paywall guest-checkout flow (client-side sign-in →
`POST /api/cms/mirror-self`), and a backstop for every other path: a trigger on
`public.profiles` queues the account and the `cms-user-sync` background job mirrors
it within a minute — all idempotent; `pnpm cms:backfill-users` catches up anything missed.
Member-scoped collections (comments, enrollments, …) carry
owner-scoped access rules (`ownsOrStaff`), with the owner forced to the
requesting user on create — but note the **SSO bridge currently authenticates
staff only**, so members reach this data through your own server routes for
now; opening `/cms-api` to member sessions is a documented follow-up.

Boundary with Supabase: security-critical per-user state that RLS clients
consume directly (auth, `profiles`, billing's ledger and entitlements in
`public.mod_billing_*`, chat, reminders) stays in `public` under RLS.

How the two backends stay separate:

- **Web/server only.** Payload runs inside the Next.js server (Node) — never in the
  mobile bundle. Its admin UI is at **`/admin`** and its REST API at **`/cms-api`**
  (moved off `/api` so it never collides with `/api/chat`, `/api/stripe/*`,
  `/api/push/*`). Collections live in `apps/nextjs/src/payload/collections/`; the
  config is `apps/nextjs/src/payload.config.ts`.
- **Its own `cms` schema, outside RLS.** Payload owns a dedicated **`cms`** Postgres
  schema _inside the same Supabase database_, but **outside Supabase RLS** by design
  — access is enforced by Payload's own role-based access-control (e.g. published-or-staff, owner-scoped rows). It
  connects as a least-privilege role **`payload_cms`** (USAGE+CREATE on `cms` only;
  nothing on `public`/`auth`) — **not** the service-role key, and server-only. The
  role + schema are created by `supabase/payload/00_cms_role.sql`, applied
  automatically on `supabase db reset` (wired via `config.toml`
  `[db.seed].sql_paths`); on hosted Supabase the **runtime DB bootstrap** (see
  § Runtime DB bootstrap below) creates them on first boot, with the password taken
  from `PAYLOAD_DATABASE_URL` (running the SQL file once in the SQL editor remains
  the manual fallback / rotation path). Payload's own tables are created and
  migrated by Payload (`pnpm cms:migrate`).
- **Single sign-on from Supabase Auth.** There is **one** login. Payload doesn't keep
  its own password — a custom auth strategy (`apps/nextjs/src/payload/auth/supabase-strategy.ts`,
  wired on the `users` collection with `disableLocalStrategy: true`) authenticates every
  CMS request from the caller's existing **Supabase** session and provisions a `cms.users`
  row on first access, linked by `supabaseUserId`. Authorization is **default-deny**: only
  app users flagged **`profiles.is_staff`** may enter the CMS (the first signup is
  auto-flagged staff), and a column-level `revoke` stops users self-escalating. The flag
  follows the CMS **roles** (admin/editor/author ⇒ staff, member ⇒ not): an admin
  changes a user's role and the `sync-user-to-supabase` hook writes `is_staff` through
  on save. Further users are **invited from the admin** (`/admin` → Users → Create New):
  a collection hook (`payload/hooks/invite-user.ts`) sends `auth.admin.inviteUserByEmail`
  and sets `is_staff` from the chosen roles via a server-only service-role client
  (`lib/supabase/admin.ts`) — the one sanctioned service-role use in the web app; the
  invitee lands on `/accept-invite`,
  which verifies the emailed `token_hash` (custom invite template — keeps the one-time
  token out of the redirect chain, where prefetchers/navigation restarts would burn it;
  the default template's implicit-flow hash tokens are handled as a fallback) and sets
  a password. The bridge stays within the kit's isolation rules — it runs
  in the Next.js server (reading `profiles` via the user's own RLS session, provisioning
  via Payload's Local API), **never** as the `payload_cms` role and **never** with the
  service-role key. The `/admin` route is gated in `proxy.ts` (anonymous → `/sign-in`,
  non-staff → `/a`), which also refreshes the Supabase session on CMS paths.
- **Media in Supabase Storage.** Uploads go to a dedicated **public-read** bucket
  **`cms-media`** (separate from the RLS-governed `user-files` bucket) via the S3
  storage adapter (`forcePathStyle: true`).
- **How each surface reads content.** The **web** renders public pages as React
  Server Components via Payload's **Local API** (in-process, fast, SEO-friendly),
  under `app/(frontend)/(public)/`. **Mobile** reads the same content over **REST**
  (`/cms-api`) through shared hooks in `@acme/app` (`usePosts`, `useEvents`, …),
  typed by `@acme/cms`, with native screens under `apps/expo/src/app/(app)/content/`.

### 4.11 Build & ship

- **Mobile:** Expo **EAS Build** (cloud builds, no local native toolchain) +
  **EAS Submit**. Profiles (`dev`/`preview`/`production`) are in `apps/expo/eas.json`.
- **Push:** **Expo Push** (free). Remote push requires a **dev build on a physical
  device** — Expo Go can't receive it on Android (SDK 53+).
- **Web:** Vercel (preview deploys, edge, SEO). Fastest setup is the one-click deploy
  plus the Supabase Marketplace integration (it auto-injects the Supabase env) — see
  the README's Deploy section.

#### Runtime DB bootstrap (zero-touch provisioning)

A fresh hosted Supabase project is **empty** — and the kit provisions it itself, so a
deploy needs no manual `supabase db push` or SQL-editor step. On server boot,
`instrumentation.ts` runs two strictly-ordered jobs, after which the existing
post-signup flow takes over:

```
boot ─ bootstrapDatabase()                 ─ getPayload() warm-up      ─ first signup
       ├ apply supabase/migrations/*.sql     └ Payload prodMigrations    └ trigger flags founder
       ├ create cms schema + payload_cms       build the cms.* tables      → /welcome → /cms-setup
       └ backfill profiles                                                 → seed CMS demo content
```

`apps/nextjs/src/lib/db/bootstrap.ts` connects over the session-mode admin URL
(`SUPABASE_DB_URL`, or the integration-injected `POSTGRES_URL_NON_POOLING`) and:

- applies pending `supabase/migrations/*.sql` — bundled into the build as a committed
  JSON module (`pnpm db:gen-migrations`; drift fails `pnpm test`) — one transaction per
  file, recorded in the **same ledger the Supabase CLI uses**
  (`supabase_migrations.schema_migrations`), so the bootstrap and a manual
  `supabase db push` are interchangeable in either order;
- creates the `cms` schema + least-privilege `payload_cms` role (mirroring
  `00_cms_role.sql`; password from `PAYLOAD_DATABASE_URL`, create-only — it never
  alters an existing role's password and refuses the dev password in production);
- backfills `public.profiles` for any account created before the trigger existed,
  flagging the earliest signup as the founder.

It's concurrency-safe (session advisory lock, double-checked inside), idempotent (a
provisioned DB short-circuits after one cheap inspection), skipped during `next build`
and when no admin URL is set, and it **never throws** — failures log `[db-bootstrap]`
and the app keeps booting. Failures also **self-heal** rather than stranding the
deploy: the boot connect retries with backoff (a just-created Supabase project can
reject its first connections), and if the whole boot attempt still fails, request
paths re-run the full bootstrap — single-flight, cooldown-limited
(`lib/db/bootstrap-runner.ts`). Until a run succeeds, the guarded Payload client
(`lib/cms/payload-client.ts`) keeps the app from opening connections as the
not-yet-created `payload_cms` role — repeated failed credential lookups trip
Supavisor's circuit breaker ("ECIRCUITBREAKER … new connections are temporarily
blocked"), which would also block the session connections the bootstrap itself needs
(the fresh-deploy death spiral) — and `/welcome` answers with an auto-refreshing
"finishing setup" page instead of a 503 dead end, so the founder's first sign-up
completes on its own once the database comes up. The manual `supabase db push` flow
remains supported in either order; opt out with `DB_BOOTSTRAP=off`.

### 4.12 Remote MCP server — `@acme/mcp`

The web app hosts a **remote Model Context Protocol server** so a workspace admin can
connect any MCP client (Claude, ChatGPT, Cursor, …) and manage CMS content + push
notifications in natural language. Full reference: **[`docs/MCP.md`](./MCP.md)**.

- **Core, not a module.** MCP clients discover auth at domain-root paths
  (`/.well-known/oauth-*`) and connect to `/mcp`, which modules (mounted under
  `/api/mod/<slug>`) can't serve. Logic lives in the server-only package
  **`packages/mcp`**; thin Next.js route handlers inject Payload + the service-role
  client, so the package stays framework-agnostic, unit-testable, and out of the
  Expo bundle. On by default (signing secret from `MCP_JWT_SECRET`, else provisioned
  in Supabase Vault); `MCP_ENABLED=off` turns the surface off.
- **Auth = OAuth 2.1 browser login** (MCP authorization spec): the app is its own
  authorization server (discovery metadata, dynamic client registration, PKCE
  S256). `/oauth/authorize` **reuses the existing Supabase `/sign-in`** and gates on
  `profiles.is_staff` — signing in is the consent. Access tokens are stateless HS256
  JWTs; refresh tokens rotate with reuse detection. State lives in three server-only,
  **deny-all-RLS** `public.mcp_oauth_*` tables (see [ERD](./ERD.md)).
- **Transport + authz.** The MCP SDK's Web-standard **Streamable HTTP** transport
  (stateless) maps a `Request` to a `Response`. `/mcp` verifies the bearer token and
  runs **every tool through the Payload Local API as the staff user with
  `overrideAccess: false`** — RBAC is enforced exactly as in `/admin`.
- **Tools:** content CRUD over an allowlist of collections, push-notification
  authoring/scheduling, and ChatGPT-compatible `search`/`fetch`. Scheduled
  notifications are delivered by the dispatch worker
  (`/api/cms/notifications/dispatch`, Supabase Cron).

---

## 5. External services (the signups)

| Service    | Used for                                | Free to start | Required          |
| ---------- | --------------------------------------- | ------------- | ----------------- |
| Supabase   | Database, Auth, Storage, Edge Functions | Yes           | Yes               |
| Vercel     | Web hosting + the AI Gateway            | Yes (Hobby)   | Yes               |
| Expo (EAS) | iOS/Android builds, submit, push        | Yes           | For mobile builds |
| Stripe     | Web payments (billing's Stripe adapter) | Yes (per-txn) | For monetization  |

Core path is **four signups** + GitHub. AI runs through the Vercel AI Gateway
under your Vercel account (billed pass-through at provider rates) — no separate
AI-provider signup.

---

## 6. Quality gates

Every change is expected to pass, locally and in CI:

- `pnpm typecheck` · `pnpm lint` · `pnpm test` (Vitest unit/integration)
- `pnpm test:rls` — proves cross-user data isolation against a real Postgres
- `pnpm test:e2e` — Playwright critical-path against the running web app
- `pnpm license:check` — fails on strong copyleft in the dependency tree
- `next build` + `expo export` build cleanly

CI (`.github/workflows/ci.yml`) runs all of these on every pull request,
including an `integration` job that boots a real Supabase stack.

---

## 7. Licensing

The kit ships under **Apache License 2.0** ([`LICENSE`](../LICENSE)). Third-party
attributions are in [`NOTICE`](../NOTICE):

- The scaffold derives from **create-t3-turbo (MIT)** — its copyright + MIT
  notice are retained; the forked commit SHA is pinned for provenance. It is a
  one-time snapshot, not a tracked upstream (the Supabase swap diverges from it),
  so discrete upstream fixes are cherry-picked rather than merged.
- The **Vercel AI SDK (`ai`)** is **Apache-2.0** — the same license as this repo.
- **shadcn/ui** and **react-native-reusables** are **MIT**; their source is copied
  into the repo and upstream attribution headers are preserved.
- **Payload CMS** and its adapters (`@payloadcms/*`) are **MIT** and pass
  `license:check`. Payload's image pipeline pulls **`sharp`**, whose native
  `sharp-libvips` dependency is **LGPL** — weak, file-level copyleft that the gate
  allows (it's linked, not modified). No Payload source is vendored.
- Everything else is permissive (mostly MIT). `pnpm license:check` enforces this:
  it fails on strong copyleft (GPL/AGPL/SSPL) and allows permissive plus weak,
  file-level copyleft (LGPL/MPL) that is safe to depend on.

_(Engineering guidance, not legal advice — have counsel review anything load-bearing.)_

---

## 8. Keeping dependencies current

Versions are centralized in the pnpm **catalog** (`pnpm-workspace.yaml`) so a bump
is one line and web/native never drift. Update channels:

| Component                                                                             | How to update                                                                                                                                      |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm packages (AI SDK, Stripe, Supabase, Next.js, React Query, Tailwind/NativeWind, …) | `pnpm update` — Renovate is preconfigured in `.github/renovate.json` to open update PRs                                                            |
| Payload CMS (`payload`, `@payloadcms/*`, `sharp`)                                     | catalog-pinned like everything else — `pnpm update` / Renovate. No Payload source is vendored. Run `pnpm cms:gen-types` after changing collections |
| Expo SDK + `expo-*` + React Native                                                    | `expo install --fix` + the Expo SDK upgrade guide (let Expo own native-compatible versions)                                                        |
| shadcn/ui & react-native-reusables                                                    | re-run the registry add (`pnpm ui-add <component>`), diff, re-apply your edits                                                                     |
| create-t3-turbo scaffold                                                              | cherry-pick discrete fixes only (not a tracked dependency)                                                                                         |

---

## 9. Caveats & gotchas

- **Store billing rules.** In-app digital subscriptions must use Apple/Google
  billing; this kit sells on the **web** only ([§4.7](#47-payments--stripe-web)).
- **Push needs a dev build.** Remote push doesn't work in Expo Go on Android
  (SDK 53+) — test in a dev build ([§4.11](#411-build--ship)).
- **AI model slugs change.** They live in one place (`DEFAULT_AI_MODEL`); update
  there, don't hardcode elsewhere.
- **Payload + Next 16 bundler.** Payload v3 requires `next` `>=16.3.3` (since 3.90; the kit is on `^16.4.6`). If
  the admin fails to build/run under Next 16's default Turbopack, fall back to Webpack
  (`next dev --webpack` / `next build --webpack`).
- **Payload DB connection (two pooler modes).** The kit splits the CMS Postgres
  connection in two. The bootstrap / migrations / advisory-lock / DDL paths need
  **session mode** (5432 / direct): a `pg_advisory_lock` must outlive its transaction.
  The **per-request Payload query pool** instead uses **transaction mode** (Supavisor, 6543) when the Vercel<->Supabase integration provides it (`POSTGRES_URL`): a fresh
  deploy cold-starts many serverless instances at once, and session mode caps clients at
  `pool_size` (~15) per role, so the burst blew the cap with `EMAXCONNSESSION` until the
  pool was multiplexed. Both are derived automatically (see `resolveRuntimeDbUrl` /
  `resolveCmsCredentials`). Transaction mode is safe here because `pg` uses unnamed
  prepared statements and `payload_cms`'s `search_path = cms` is set at the **role**
  level (not just per-connection). An **explicit `PAYLOAD_DATABASE_URL` still wins for
  both** — keep it **session/direct** (5432), since it also drives the lock/DDL paths.
  Operationally you can also just raise the pooler `pool_size` in the Supabase dashboard.
- **Two auth systems.** Payload `users` (content editors at `/admin`) are **not**
  Supabase users (app users). Different tables, different sessions — don't conflate them.
