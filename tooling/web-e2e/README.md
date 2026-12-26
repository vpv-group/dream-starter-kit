# @acme/web-e2e — Playwright end-to-end tests

Browser tests for the web app, run against a **live local Supabase** + the Next.js
app. CI provisions both automatically (see `.github/workflows/ci.yml` → the
`integration-e2e` job, gated by the `integration` job); the steps below are for
running them on your machine.

**Which server the suite runs against.** On your machine it is `next dev`. CI
sets `E2E_SERVER=prod`, which runs a production build (`next build && next
start`) on one runner: that is what ships (the production bundle, the runtime DB
bootstrap, Payload's `prodMigrations`), and it fits the runner, where `next dev`
kept every route it compiled in memory and outgrew it. In the kit's own repo a
second job (`integration-dev`) runs the founder setup and `src/smoke.spec.ts` on
`next dev`, so a new clone's first run stays covered. To reproduce a CI failure:

```bash
E2E_SERVER=prod pnpm test:e2e   # stop any server on :3000 first, or it is reused
```

**The run report.** In CI the suite writes a report to the job's summary page
and its log (`run-report.ts`): failed tests, tests that passed only on the
retry, skipped tests with their reasons, the 10 slowest tests, the duration and
the lowest free memory. CI retries a failed test once. A retried test is a
defect to fix, never to skip: [`docs/TESTING.md`](../../docs/TESTING.md) →
Flaky tests.

## Run locally

```bash
# 1. Boot the local backend (Postgres + Auth + Storage) and apply migrations + seed
supabase start
supabase db reset            # applies supabase/migrations + supabase/seed.sql

# 2. Point .env at the local stack (copy the keys `supabase start` printed)
#    NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY

# 3. Install the browser once
pnpm --filter @acme/web-e2e exec playwright install --with-deps chromium

# 4. Run the suite (Playwright starts `next dev` for you and reuses it if already up)
pnpm test:e2e
```

Local Supabase runs with email confirmations **ON** (matching hosted Supabase
defaults): sign-up lands on `/check-email`, and the specs complete it by pulling
the confirmation email from **Mailpit** — the mail-catcher bundled with
`supabase start`, at `http://127.0.0.1:54324` (`[inbucket]` in
`supabase/config.toml`; override with `MAILPIT_URL`). See
`src/helpers/mailpit.ts`. The app, stub server, Mailpit and database addresses
the specs use come from `.env`, the environment or `supabase/config.toml`
(`src/helpers/stack.ts`), so a second checkout on moved ports tests its own
stack (root README → Running a second local stack). Changing auth config requires `supabase stop &&
supabase start` — a `db reset` alone doesn't apply it.

The kit ships an **empty seed** (no demo accounts) — the first UI signup becomes
the owner, who is routed through `/welcome` → `/cms-setup` to seed the CMS
before `/admin`; every later signup lands on the app home (`/a`, the dashboard). The `setup` project
(`founder.setup.ts`) provisions that founder first (and saves their session for
`staff-invite.spec.ts`), so the parallel specs that assert "sign-up → dashboard"
run as non-staff users. Each spec uses a unique email so repeated runs against
the same DB don't collide. The staff-invite spec also needs
`SUPABASE_SERVICE_ROLE_KEY` in `.env` (the invite hook uses it).

## What's covered

| Spec                            | Flow                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `founder.setup.ts`              | Setup project (runs first): the runtime DB bootstrap health gate (`/api/health/db` must not report `error`; in CI it must be `ok` — see the TLS section below), then founder sign-up → confirm via Mailpit link → `/cms-setup` seeds the CMS → `/admin`. Provisions the founder + seeded content the rest of the suite relies on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `smoke.spec.ts`                 | Landing renders; a protected route redirects signed-out users to `/sign-in` (with `redirectTo`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `auth.spec.ts`                  | Sign up → confirm (emailed link, and the manual 6-digit code path) → dashboard; unconfirmed sign-in re-sends the confirmation; a signed-in user is bounced away from auth pages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `signup-phone.spec.ts`          | The phone step (its own `phone` project after the main suite, because the setting is site-wide; numbers from `[auth.sms.test_otp]`): required and optional, a wrong code, resuming halfway, verifying later from `/profile`, log in by phone, an unknown number refused, existing accounts left alone, and `/admin` showing then clearing Phone Verified.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `critical-path.spec.ts`         | Sign up → confirm → schedule a reminder (the reference RLS-backed CRUD flow).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `staff-invite.spec.ts`          | Founder invites a user from `/admin` → invite email → `/accept-invite` (fresh browser context) → set password → `/admin`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `profile.spec.ts`               | Account settings on `/profile`: profile metadata (name / job title / phone) persists; invalid phone rejected; password change then sign-in with the new password; secure email change — confirmation emails to **both** addresses, first link shows "One more step", second completes it, then sign-in with the new email; an invalid email-change link shows the expired state. (The reauthentication-code path needs a >24h-old session and isn't covered.)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `admin-users.spec.ts`           | Founder edits a member in `/admin/collections/users/:id`: email + phone write through to Supabase (pre-confirmed email, `profiles.phone`), Change Password (a modal) sets a password, and the member signs in with the new email + password. A second case sends a reset email instead: the member opens its one-time link, chooses a password and signs in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `admin-nav.spec.ts`             | The `/admin` sidebar as the founder: the kit's sections in order, a module's links in its section (Commerce), one group open at a time, a child page (Lessons) keeping its parent's link (Series) active, and the gear menu. Runs at 1600 px (Payload starts with the sidebar closed below 1441 px).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `admin-home.spec.ts`            | The admin Home and Alerts: a failed push notification shows in Needs Attention; the kit's and the modules' number tiles and the setup guide render; the Alerts button lists it and links to `/admin/alerts`; an alert can be snoozed and brought back.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `admin-settings.spec.ts`        | All Settings lists the kit's settings, connections and modules; Connections lists the installed connectors; a module's page has tabs to its lists and settings (the module's row), and `/admin/modules/<slug>/settings` goes there; turning a module off asks first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `admin-lists.spec.ts`           | Saved views and Group By: the Users list offers the seeded shared views (Members, Staff, Invited, Suspended) and Group By; a seeded view (Reports → Open) applies and clears; billing's numbers show above the Subscriptions list and filter it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `admin-responsive.spec.ts`      | Responsive and accessibility pass over the kit's admin screens: at phone, tablet and desktop widths, in light and dark, each shows its heading, fits the width with no sideways scroll and logs no page error (the account page included); on phones each screen's end scrolls clear of the bottom bar; at desktop width the kit's own regions pass axe's WCAG A/AA checks (`@axe-core/playwright`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `admin-login.spec.ts`           | Signing in as the admin (founder credentials) routes through `/welcome` into `/admin`, with the Payload UI rendered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `subscription.spec.ts`          | The Payload Stripe webhook mirror (self-signed `customer.subscription.*` events → the read-only CMS `subscriptions` collection; bad signatures rejected), its access control (anonymous denied, staff read-only, REST proxy off), and — when a test-mode `STRIPE_SECRET_KEY` is set — real Stripe Checkout subscription creation as an authenticated user and as a guest with the `4242 4242 4242 4242` test card.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `paywall.spec.ts`               | Anonymous-first identity + the premium-content paywall: favoriting as a logged-out visitor mints a real anonymous account (`public.content_favorites`); a premium post is gated (blurred body + on-page dock); a free user gaining an active subscription unlocks the body (the `usePremium` gating flip); and — when a test-mode `STRIPE_SECRET_KEY` is set — the billing `express-intent` route (the embedded paywall's backend) creates a real Stripe subscription intent. The full embedded Apple/Google-Pay + `4242` card payment runs through Stripe's payment iframe and is verified manually, not in CI. The suite runs with Supabase CAPTCHA off, so anon sign-in/favorites need no token; to exercise the Turnstile widget locally set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` to Cloudflare's always-pass test key in `.env` (see `docs/TURNSTILE.md`) — but note it keeps pages from reaching `networkidle`, which a few specs wait on. |
| `billing-staff-support.spec.ts` | Workspace (company) billing and the staff support view: staff find a workspace from `/billing`'s "Billing account for" switcher, grant it a no-charge plan, every member is unlocked on a premium post, the owner sees it as complimentary, and revoking gates members again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Reproducing hosted-Supabase TLS locally (optional)

Hosted Supabase serves Postgres over TLS with a cert chain rooted in
Supabase's **own CA** — no client trust store verifies it. CI mirrors that
(`.github/workflows/ci.yml`): it enables TLS on the local DB container with a
throwaway self-signed cert and appends `sslmode=require` to `SUPABASE_DB_URL`
and `PAYLOAD_DATABASE_URL`, so the app's runtime DB bootstrap and Payload's
pool exercise the exact hosted connection path; `founder.setup.ts` then fails
the suite if `/api/health/db` doesn't report `ok`. To reproduce locally:

```bash
supabase start
bash tooling/scripts/enable-supabase-db-tls.sh   # idempotent; --disable reverts
# in .env: append ?sslmode=require to SUPABASE_DB_URL
#          and    &sslmode=require to PAYLOAD_DATABASE_URL
pnpm test:e2e
```

This is **not required** for normal local runs — without `sslmode` in `.env`
the bootstrap connects plaintext and the suite stays green. Plaintext clients
keep working with TLS enabled (`ssl=on` doesn't force SSL). The cert + config
live together in the DB docker volume (so a half-applied state can't brick a
boot), but the supabase entrypoint resets `postgresql.auto.conf` on container
recreation — just re-run the (idempotent) script after
`supabase stop && supabase start`.

CI also leaves `PAYLOAD_SECRET` / `PAYLOAD_DATABASE_URL` **unset**: the e2e
run exercises the zero-touch path a clone-and-connect deploy takes — both are
derived from `SUPABASE_SERVICE_ROLE_KEY` and the runtime bootstrap creates the
`payload_cms` role with the derived password on the app's first boot. Locally
keep them set (the `db reset` path provisions the role with the dev password,
which wouldn't match a derived one).

## Deliberately not covered here

- **Stripe → `public.*` webhook delivery** — the edge-function side of the
  pipeline needs `stripe listen` forwarding to the local function. The Payload
  webhook mirror IS covered (see `subscription.spec.ts`, which signs its own
  events); the Checkout flows there also stay skipped until you provide
  test-mode keys.
- **AI chat round-trip** — sending a message needs a real `AI_GATEWAY_API_KEY`
  (not present in CI). Thread/message persistence + isolation are covered by the
  RLS regression (`pnpm test:rls`); add a `chat.spec.ts` with a mocked or
  test-keyed model when you want full coverage.

These are intentional module points, not bugs — the security-critical paths
(auth, route protection, RLS isolation, CRUD) all run in CI on every PR.

## Live check: Connect with Stripe on a deployed site

`live/stripe-connect.live.spec.ts` runs the whole "Connect with Stripe" flow
against a **deployed** kit site in Stripe test mode. It connects in test mode
under Modules → Billing, finishes Stripe's onboarding, registers the webhook,
saves a plan, buys it with `4242 4242 4242 4242` and checks `/billing`. It
has its own config, so `pnpm test:e2e` and CI never run it. The site needs a
Meet Dream license (set up on a public https domain) and no
`STRIPE_SECRET_KEY` / `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.

```bash
LIVE_SITE_URL=https://your-site.example \
LIVE_ADMIN_EMAIL=admin@your-site.example LIVE_ADMIN_PASSWORD='…' \
pnpm -F @acme/web-e2e exec playwright test -c live.config.ts --headed
```

Stripe's onboarding pages change often: the script presses its test-mode
shortcuts, and in a headed run you can finish any step by hand. Screenshots of
each step land in `test-results/live/`. `LIVE_DISCONNECT=1` disconnects at
the end; `LIVE_PLAN` picks a plan by name.

## Fake meetdream.com for "Connect with Stripe"

`stub-stripe.mjs` (served by the stub server on :4010, or `STUB_SERVICES_PORT`) is a fake meetdream.com
Stripe broker with an in-memory fake Stripe API, following
`packages/mod-kit/contracts/stripe-connector.json`. `src/stripe-connect.spec.ts`
runs in its own `stripe-connect` project after the main suite. Test controls:

| Endpoint                                                     | What it does                                                                           |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `GET /stripe-onboarding`                                     | "Stripe onboarding": marks the site connected, redirects back with `?stripe=connected` |
| `POST /__stripe/scenario {ready?, down?}`                    | onboarding not finished / meetdream.com down                                           |
| `POST /__stripe/pay {subscriptionId \| paymentIntentId}`     | stands in for Stripe.js: marks it paid and delivers the events, signed for the site    |
| `POST /__stripe/emit {type, object, id?, created?, secret?}` | delivers any event (forged, replayed, old)                                             |
| `GET /__stripe/log`, `GET /__stripe/state`                   | what the site sent; the fake Stripe objects                                            |
| `POST /__stripe/reset`, `POST /__stripe/drain`               | forget everything; wait for queued deliveries                                          |
