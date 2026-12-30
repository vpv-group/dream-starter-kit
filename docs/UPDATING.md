# Staying up to date with the kit

> You forked or cloned the **Dream Starter Kit** and made it yours. The kit keeps
> evolving — bug fixes, new modules, security hardening — and you want those
> changes without throwing away your own work. This is the **tested workflow** for
> pulling upstream into a downstream repo and keeping the relationship healthy so
> every future update is a routine three-way merge.
>
> **Conventions & recipes:** [`CLAUDE.md`](../CLAUDE.md). **Architecture:**
> [`ARCHITECTURE.md`](./ARCHITECTURE.md).

The whole thing rests on one git fact: a merge is clean and incremental only when
the two branches **share history** (a common ancestor). Get that ancestor in place
once, never squash it away, and updates stay easy forever.

---

## Automatic update PRs

Once GitHub is connected in **/admin → Updates** (see
[`MODULES.md`](./MODULES.md#admin-panel--automatic-updates)), the daily
`module-ops.yml` run does this routine for you. Kit updates are free and need
no license key or stored secret. The `kit-update` job:

1. Finds the kit's newest **published release**: the highest `vX.Y.Z` tag
   whose GitHub Release is out (`pnpm mod ops kit-plan`). Never `main`, never
   a pre-release such as `v2.4.0-rc.1`, and never a tag whose release run is
   still going. If that release is already merged, or the kit hasn't
   published one yet, it exits with a notice.
2. Verifies the release's **build attestation**: it rebuilds the release's
   source archive from the tag and checks it with `gh attestation verify`
   against the kit repository. A release that doesn't verify is never merged.
3. Merges the release into a `dream/kit-update-<date>` branch.
   - A repo that shares no history with the kit (a Vercel clone, "Use this
     template") first gets a **baseline**: `pnpm mod ops baseline` records
     the kit release matching its `package.json` version as an ancestor
     with `git merge -s ours` (no file changes), pushed to the default
     branch, or carried in the update PR when branch protection refuses.
     The update is then a normal three-way merge. Only when the kit has no
     release for that version does it fall back to
     `--allow-unrelated-histories`.
   - Conflicts in **generated** files (lockfile, Payload and Supabase types,
     the migrations bundle, `*.generated.*`) take the release's side
     (`mod ops resolve-generated`, run with `tsx` rather than `pnpm mod`
     because pnpm won't start while a `package.json` has conflict markers),
     then everything is regenerated:
     `pnpm mod:align`, `pnpm install`, `pnpm mod sync`,
     `pnpm db:gen-migrations` and both
     gen-types against a Supabase started on the runner.
   - Any `package.json` both sides changed is merged key by key: the
     release's dependency versions win, your own name, scripts and
     settings stay.
   - Any other hand-written file both sides changed **keeps your version**,
     and the release's change is saved under `.dream-update/conflicts/`
     (see [Finishing an update](#finishing-an-update)). **No conflict
     markers are ever committed**, so everything is regenerated either way
     and the PR's checks test the app as it will be. The PR gets the
     `dream-update-conflicts` label and waits for that one finishing step.
   - Files you pinned with `merge=ours` in `.gitattributes` keep your side
     without counting as conflicts: the job switches the driver on.
   - **Modules you removed stay removed** (`pnpm mod remove`, listed under
     `tombstones` in `modules.lock`). The job merges the release plus one
     commit that puts those modules back as they were at the merge base
     (`mod ops kit-prepare`), so the release's changes to them never come
     back, aren't saved under `.dream-update/conflicts/`, and aren't
     carried by rename detection into a module of yours that started as a
     copy of one. The release tag stays an ancestor. Anything still left
     under a removed module after the merge is deleted, and so is its
     `@acme/mod-<slug>` entry in `apps/*/package.json`. `modules.lock` is
     merged key by key like a `package.json`. This needs the job from kit
     2.21.18 or later, so the first update to it can still need a hand.
4. Opens one PR labeled `dream-update` that shows the version jump. Later
   runs refresh that same PR instead of opening another.

**Merging.** With **Merge updates automatically** on (the default), the
`merge` job merges the PR with a **merge commit** once every check passes,
there are no conflicts, and the release has soaked for 72 hours. Major
versions, migrations that remove data and changes to `.github/workflows/`
always wait for you, and a failed production deploy pauses automatic merging
(MODULES.md has the full list). With it off, review the PR, run the
post-merge validation below and merge it yourself — **merge commit, never
squash**.

- **One at a time.** **Update all** starts only the first update: the kit
  when there's a kit release, otherwise the module that others depend on.
  The rest wait in that PR's marker and start, one per merge, after it
  merges. Every update regenerates the same files (lockfile, registries,
  migration pins), so two open at once would leave the second stale.
- Turn the daily check off with **Automatic updates** in /admin → Updates.
- Run it now with **Check now** there, or with **Update** / **Update all** on
  the **Updates available** bar at the top of /admin, which shows whenever the
  kit or a module is behind.

**New in 2.22.1 — the native chat is rebuilt.** On iOS and Android, answers
appear while they are written, with Markdown, thread titles, the paywall's
message and the empty chat's welcome (chat 1.8.11). What changes for an app that
updates:

- **An empty chat no longer shows the demo questions.** Write your own title,
  text and up to four questions in the chat's settings, under **Welcome**.
- **The native chat changes for everyone** with your next app update; there is
  no switch for it.
- **Off until you choose it:** **Rolling Hours** limits (say 20 messages per
  5 hours) next to the calendar periods, and `WWW_REDIRECT`
  ([MCP.md](MCP.md)).

**New in 2.22.0 — the app signs in like the website.** The native app has new
sign-in screens on the same Supabase auth, settings and after-sign-in steps as
the website. What changes for an app that updates:

- **New accounts are asked for a first and last name** right after signing in,
  if they don't have one yet, on the website and in the app. Accounts that
  already exist are never asked.
- **Slides saved in App Onboarding now show** in the app when nobody is signed
  in. Check them before you ship a new build; with none, the app shows its icon.
- **Off until you turn them on:** a phone number verified by text at sign-up
  (needs an SMS provider), Facebook sign-in, Apple's own sheet on iPhone, and
  emailed links that open the installed app. The last two need their setup and
  a new native build.
- **The app adds two native packages** (`expo-apple-authentication` and
  `expo-crypto`), so make a new native build with this version.

Setup for each is in [AUTH.md](AUTH.md).

**New in 2.21.0 — connectors serving several modules, module replacement and
Slack.** A module can now be a **connector** (`kind: "connector"`) that serves
several modules at once: `adapters: [{ for, server, web, native }]` lists its
targets, which are optional (a target that isn't installed is skipped), and
`cms.settingsTabFor` takes a list. Connectors reach an optional target's
functions with `getModServices(slug)`. A module can also `replace` an
installed one: `pnpm mod add` removes it keeping its data and carries its
migration history over, and the install PR waits for your review like a
removal. The connector broker gains Slack (`getConnectorBroker()?.slack`),
which Meet Dream's Slack connector uses (Lists, AI Chat, canvases and huddle
notes). AI Chat 1.8.0 exposes its channel framework and a token-capped
`generateChatText` as services (`getModServices("chat")`) for connectors
that serve chat without importing it. Installed modules keep working
unchanged; this update changes `.github/workflows/module-ops.yml` (the PR
title and label of a replacing install), so its PR waits for your review. See
[MODULES.md](MODULES.md) → Adapters and connectors, Slack sync and Lifecycle.

**New in 2.20.0 — context menu and hover card in `@acme/ui`.** The shared
UI package gains shadcn's `context-menu` and `hover-card` (added with the
shadcn CLI), and dropdown submenu triggers now look like the other menu items.
The Notes module needs both components. Nothing to do.

**New in 2.19.0 — CI runs the E2E tests against a production build.** The
same tests now run against `next build && next start` on one runner, instead
of `next dev`, so a run gives its verdict in about 10–12 minutes instead of
25–35 and uses about 50 runner-minutes (what a private repository is billed).
A failed test is retried once, not twice, and each run's summary page lists
the failed, retried, skipped and slowest tests; [TESTING.md](TESTING.md) has
the flaky-test policy. `pnpm test` now warns when a Payload collection
changed without a migration. The /admin assistant answers "what's new in
Dream?" from Dream's release notes (the `kit_updates` MCP tool), and new apps
start with `npm create dream`. This update changes `.github/workflows/ci.yml`,
so its PR waits for your review; if you changed that file, take the release's
version from `.dream-update/conflicts/`.

**New in 2.18.0 — Claude finishes updates, and /admin shows their progress.**
An update that needs a finishing step (your own changes overlap, or a check
fails) is finished on GitHub by Claude through your own Vercel AI Gateway
when the repository has the `AI_GATEWAY_API_KEY` secret (**Let Claude finish
updates automatically** in /admin → Updates). Home has an **Updates** widget
while anything is available or under way, and the bar above /admin says
where each update is ("Running checks 3/7", "Ready to merge — checks
passed"). Nothing about updates shows as an error any more: when you're
needed, **Finish update** offers GitHub Copilot, Claude Code, Cursor or
Codex with the prompt filled in, and Claude's questions open beside /admin
in the assistant. Needs meetdream.com's update (already live). Nothing to do
after updating; see [Claude finishes it for you](#claude-finishes-it-for-you).

**New in 2.17.0 — update PRs that build, one at a time.** An update that
conflicts with your own changes no longer commits conflict markers: a
`package.json` merges key by key, any other file keeps your version (a
module file takes the release's), and the other side's change is saved in
`.dream-update/conflicts/` for one finishing step. Everything is
regenerated either way, so the PR's checks test your app as it will be, and
it never merges while `.dream-update/` is in it. **Update all** now starts
one update at a time, the kit first, then modules in dependency order. Files
you pinned with `merge=ours` are honored by the automatic kit update.
Nothing to do after updating; see [Finishing an update](#finishing-an-update).

**New in 2.11.7 — admin pages end above the phone's bottom bar.** On phones
the last lines of a long admin page (Home's last card, the end of All
Settings) sat behind the bottom bar and couldn't be scrolled into view.
Every page now ends above the bar, and a short page no longer scrolls under
Updates available on phones either. On tablets the Account page no longer
scrolls sideways. Nothing to do after updating.

**New in 2.11.6 — the assistant no longer covers the bar above /admin.** The
bar above every admin page (a critical alert, or Updates available) is part
of the page, and the assistant sat on top of it: across most of it when
expanded, and all of it on phones and tablets. The assistant now starts
below the bar and takes the room back when the bar is dismissed or scrolled
away. Two more fixes for the same bar: the sidebar's settings menu and Sign
out no longer drop off the bottom of the screen while Updates available is
showing, and from 769 px up a short admin page no longer scrolls by the
bar's height. Nothing to do after updating.

**New in 2.11.4 — the Modules screen's versions stay current.** At boot the
app copies each module's version into its Modules row. That copy re-validated
the module's whole row, saved settings included, so one setting that no
longer validated (say, a featured plan that was since deleted) stopped the
copy for that module and every one after it: the screen kept showing old
versions after an update had shipped. Now a row that won't validate gets
just its version written, one failing row no longer stops the others, and
failures are logged (`[reconcile-modules]`).

**New in 2.11.3 — one Update button reacts at a time.** On the Modules
screen, clicking **Update to x** on one module no longer greys out every
other Update button (they shared one "busy" flag, so it looked as if all of
them had started). Only the clicked button shows "Starting…", and that row
then shows "Update started", "Updating…" or "Update PR open", linking to
the run or pull request.

**New in 2.11.2 — module updates in dependency order.**

- **Update all is one click for everything.** It starts the kit and the
  modules others require first; each waiting module (shown as "after CRM"
  or "after the kit update") starts by itself when the PR it waits for
  merges, with the same approval. The daily check does the same
  (docs/MODULES.md → Updating modules in order).
- **`requireVersions`** in a module's manifest names the release of a
  required module it needs; `mod add`/`update`/`sync` stop early with the
  update to run first.
- `mod status` ignores release candidates and lists `waitsFor`.
- **This update changes `.github/workflows/module-ops.yml`** (a `queue` op,
  an `after-merge` job on merged update PRs, a `then` input), so its
  kit-update PR waits for your review.

**New in 2.11.1 — module CI runs in the kit.** Tooling, CI and docs; no app
behaviour changes:

- **`pnpm mod ci`** installs a module repo the way an app does and runs the
  gates; the reusable `.github/workflows/module-ci.yml` tests the oldest and
  newest kit a module's kitCompat allows, plus kit main nightly
  (docs/MODULES.md → Module CI). Module repos switch their `ci.yml` to the
  short caller in `tooling/mod/templates/module-ci.yml`.
- **`mod add`/`mod update` pick the newest release tag**, never a release
  candidate.
- **This update changes `.github/workflows/`** (a new reusable workflow, a
  kit-repo-only job in `ci.yml`, an input in `release.yml`), so its kit-update
  PR waits for a person's review. Nothing new runs in an app's CI.

**New in 2.11.0 — client workspaces.** For apps that run workspaces
(docs/WORKSPACES.md):

- **Staff set up client workspaces.** A workspace can start with no owner,
  staff invite several people with any role and manage roles after they join
  (Members in staff mode), and ownership can be transferred.
- **One workspace switcher.** The header's staff filter moved into the
  sidebar switcher's Staff section. Modules should read
  `useCurrentWorkspace()` (`useWorkspaceView()` still works).
- **A workspace for everyone.** New Account model options create a workspace
  automatically and accept invitations automatically, and a workspace can let
  its company email domain join automatically. Defaults keep 2.10 behaviour.
- **Native slots** (`slots.native`) and `ctx.host.workspaces` for modules.
- **After merging:** `pnpm db:reset` (two SQL migrations and one Payload
  migration), then `pnpm db:gen-types` and `pnpm cms:gen-types`. Forks that
  redefine `apply_invitation`, `create_invitations` or `guard_owner_role`
  should re-check their versions against
  `20261201000000_staff_client_workspaces.sql`.

**New in 2.10.1 — kit updates that conflict now open their PR.** Fixes
from the first app update to 2.10.0:

- **The update job no longer fails on a conflicted `package.json`.** It
  ran its conflict resolver through `pnpm mod`, and pnpm won't start while
  any `package.json` has conflict markers, so the job exited before opening
  a PR, with the error hidden. It now runs the resolver with `tsx`.
- **Fewer conflicts left for a person.** The update merges the Payload
  migrations index and `modules/.mod-lock.json` from both sides instead of
  leaving them as conflicts, and treats Payload's `importMap.js` as
  generated. Kit updates and module installs now regenerate the import map
  (`pnpm cms:gen-importmap`, new).
- **The conflicted PR's text is right.** It no longer says the PR "can merge
  as is". It says which generated files took the release's side (lockfile,
  registries, types, import map) and lists the full sequence: `pnpm
mod:align`, `pnpm install`, `pnpm mod sync`, `pnpm db:gen-migrations`,
  `pnpm db:reset`, both gen-types, `pnpm cms:gen-importmap`.
- **A module that sets `admin.group` by hand no longer stops the app at
  boot.** 2.10.0 threw while loading Payload's config. For 2.10.x a group
  that names a section ("Marketing") or the module itself ("Feedback") is
  placed there, with a warning naming the fix (`inSection()` / `childOf()`,
  or leave it out); any other label still throws. 2.11 will throw for all.
- **Kit tests no longer fail on an app's own lists.** The admin consistency
  test fails only for what the kit ships; your own collections, globals and
  modules get a printed warning (its index rule would otherwise need your
  own schema migration). The admin-theme tests read your own defaults
  instead of the kit's colors and radius, and the admin-settings test shows
  every module on one page.

**If Update fails right after "Automatic merge failed"**, your app is still
running the old job: an app updates with its own `module-ops.yml`, so the
fix reaches it only after an update lands. Make the one-line change once by
hand (in the "Merge the release" step, replace
`pnpm --silent mod ops resolve-generated` with
`tooling/mod/node_modules/.bin/tsx tooling/mod/src/cli.ts ops resolve-generated`),
merge it, then click Update again.

**New in 2.10.0 — the admin assistant and the phone admin.** AI Chat 1.4.0
(it needs kit 2.10.0) adds an **assistant** docked beside `/admin`, like
Shopify's Sidekick:

- **Where:** the header button (⌘/Ctrl + I) or the composer on Home opens
  it. It can expand across the page.
- **What it can do:** it uses the kit's MCP tools as the signed-in staff
  member. Reads run straight away; every change waits for Confirm. Each
  tool call is audited.
- **Conversations** are the person's chat threads, so they also show in
  `/a/chat`.
- **Setup:** it needs an AI Gateway key, but no `MCP_JWT_SECRET`.
  `MCP_ENABLED=off` turns it off (PLAN §18.4).

On phones `/admin` gets a Liquid Glass bottom bar (Search · Home, Content,
People, ☰ · Assistant) and tidier headers: a list's title with one primary
button and a ⋯ menu (PLAN §15.3).

For module authors:

- **Host service `ctx.host.mcp`:** the kit's MCP tools in-process, for
  staff, audited.
- **Manifest `admin.assistant`:** one module per site draws the assistant
  panel and Home composer.

See docs/MODULES.md and docs/MCP.md → In-process use. No migrations, no env
changes and no workflow changes.

**New in 2.9.0 — the redesigned `/admin`.** The admin is organised into
sidebar sections with family tabs, a Home of alerts, numbers and a setup
guide, an Alerts page, All Settings and module pages, moderation, record
actions, version history, AI Agents and View as User
(docs/design/admin-navigation/PLAN.md, BUILD.md). Each staff role now sees only its
part: authors get Content and edit their own posts, editors add Community,
Marketing and Channels, and People, Commerce, Settings and System are for
admins (the settings globals are admin-only to save). Content, settings and
Commerce pages are laid out in tabs with record actions (Manage in Billing,
⋯ Open in Stripe, Uninstall with row counts, Send Test Email, Update All).
Billing 2.6.0, AI Chat 1.2.0, billing-adapter-stripe 1.3.2 and Docs 1.0.2
come with it; billing and chat need kit 2.9.0. For module authors: alerts
gain a `success` severity (with `since`), a Home tile can stay off the
default Home (`admin.home.stats[].home: false`), and the generated registry
lists each module's tables. Two **additive** Payload migrations (more lists
with saved views; search indexes, plus one in the docs module). No workflow
changes. Locally, `pnpm dev` no longer stalls on a "data loss" prompt once
comments exist.

**New in 2.8.0 — manage billing from MCP; coupons switch off in Stripe.**
Billing 2.5.0 adds `billing_*` tools to `/mcp` to read, create, edit, delete
and re-sync plans and coupons (docs/MCP.md → Billing tools). A coupon's
**Active** switch now turns its Stripe promotion code off and on, and deleting
a plan or coupon retires it in Stripe (billing-adapter-stripe 1.3.0); a plan
whose product is missing from the Stripe account is recreated on save.
Updates now wait until a kit release is published, so a just-tagged release
is never offered before its attestation exists. `pnpm mod:align` also lines
modules up with each other: two modules on different versions of a package
the app doesn't declare move to the higher one within a major version
(MODULES.md → One version of each shared package). No migrations or workflow
changes.

**New in 2.7.2 — custom paywalls reuse billing's modal.** Billing 2.3.0
exports its paywall building blocks (`PaywallModal`, `PaywallOffer`,
`useWebPaymentProvider` from `@acme/mod-billing/web`, and the paywall copy
helpers from `@acme/mod-billing`), so a module with its own purchase flows
(several plans, a one-time purchase) reuses the modal instead of forking it
(docs/BILLING.md §5.6). Exports only: no runtime, schema or dependency
changes.

**New in 2.7.1 — registry modules install cleanly and survive kit
updates.** Modules now follow the app's versions of shared packages: `mod`
rewrites a module's spec for any package the app declares (MODULES.md → One
version of each shared package). If you update by hand, run `pnpm mod:align`
before `pnpm install`; the automatic update PR does it for you. Modules with
public or embeddable pages (`/feedback`, `/embed/<slug>`) now install from
/admin, and a module with a native plugin passes `format`. Dependencies are
updated to their latest compatible versions (Expo Router 58.0.33). The release
changes `.github/workflows/module-ops.yml`, so its update PR waits for your
review.

**New in 2.7.0 — modules install with their dependencies.** Installing a
module that `requires` another (e.g. Projects · GitHub needs Projects) now
adds both in one pull request, and /admin's Install drawer shows each
install's progress (Starting → Preparing → Running checks → Deploying →
Installed), lets you start several at once and won't request one twice
(MODULES.md → Lifecycle, Admin panel). The release changes
`.github/workflows/module-ops.yml`, so its update PR waits for your review.

**New in 2.6.1 — "Updates available" in /admin.** A bar above every admin
page lists the starter kit and modules that are behind their newest release,
with **Update** / **Update all** (MODULES.md → Admin panel + automatic
updates). Nothing to do: it appears once this release is merged.

**New in 2.6 — billing core + payment providers.** Billing 2.0 is
provider-neutral; Stripe moved into its own preinstalled module,
`billing-adapter-stripe` (docs/BILLING.md, docs/STRIPE.md). The update keeps
working without anything from you:

| What changed                                                                                                                                                                                                                                               | What to do                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Stripe webhook moves to `/api/mod/billing-adapter-stripe/webhook`. Billing forwards the old `/api/mod/billing/stripe/webhook` for one release; the adapter's hourly check registers the new endpoint (same Vault secret) and **disables** the old one. | After the new endpoint shows a successful delivery in Stripe, delete the old (disabled) one. With `stripe listen`, use the new path.                              |
| The billing ledger gains a `provider` everywhere, per-provider customer links and the `mod_billing_entitlements` view (expand-only; `mod_billing_customers` stays one more release).                                                                       | Nothing. Custom code that read `mod_billing_subscriptions` for gating should read `mod_billing_entitlements` (or `usePremium`).                                   |
| Billing keeps **billing tags** in step (plan, status, billing cycle, store), adopting your existing "Free" and plan-name tags. Users who churned lose their plan tag.                                                                                      | Check notification audiences that target plan tags; tag names are configurable in Modules → Billing → **Tags**.                                                   |
| Stripe can be connected with **Connect with Stripe** (Modules → Billing) instead of env keys. Your `STRIPE_SECRET_KEY` keeps working and wins.                                                                                                             | Nothing. `SITE_URL` is gone (unused); `STRIPE_PRICE_*` are legacy and go in a later release.                                                                      |
| The paywall and `/checkout` render the installed payment provider's form; the host no longer depends on `@stripe/*`.                                                                                                                                       | If you customized `components/paywall/*` or `components/checkout/*`, re-apply your changes in billing (see billing 2.2 below; the Stripe form is in the adapter). |

If your app removed billing's Stripe module or doesn't receive it with the
update, add it with `pnpm mod add billing-adapter-stripe` — until then checkout
answers "Billing not configured", and Modules → Billing shows staff a
"No payment provider installed" notice. If your app removed **billing** itself, the
merge still brings `modules/billing-adapter-stripe/` (a new folder), which
`requires` billing: delete that folder too (like the modify/delete conflicts
below), then `pnpm mod sync`.

**Also in 2.6 — billing 2.1: workspace plans and staff support.** Expand-only
migration (`006_workspaces_and_grants`): `org_id`, `granted_by` and `note` on
purchases, `mod_billing_org_customer_links`, and the entitlements view now
includes your workspaces' purchases and drops expired staff grants. Nothing to
do. If custom code reads `mod_billing_entitlements` for **personal** state only,
filter `org_id is null` (members now also see their workspaces' rows). Custom
payment providers: `createPortalSession` / `listInvoices` now take
`{ subject }` (`{ userId }` or `{ orgId }`) instead of `{ userId }`
(docs/BILLING.md §5.1, §10).

**Also in 2.6 — billing 2.2: the paywall and checkout move into billing.**
`apps/nextjs/src/components/paywall/*`, `components/checkout/*`, the
`/checkout` pages, `lib/paywall-copy.ts` and `lib/billing-plan.ts` now live in
`modules/billing` (docs/BILLING.md §5.6); `/checkout` is a generated stub, and
posts show the paywall through billing's `premium-content` slot. Kit 2.6 adds
the seams that make this possible (slots, host components, host services —
docs/MODULES.md). If you changed any of those host files, the merge reports
them as modify/delete conflicts: re-apply your change on the billing file, then
delete the host file. `useCaptcha` now comes from `@acme/app` (the host's
`components/captcha/captcha-provider` still re-exports it).

**Also in 2.6 — Connect with Stripe uses Stripe Connect.** Meet Dream is now a
Stripe Connect platform (the model Stripe recommends): connecting runs Stripe‑hosted
onboarding for a new connected account, Meet Dream makes the site's Stripe calls
and delivers its webhooks, and no token ever expires. The connector broker's
`token()` is replaced by `status()`, `forward()` and `setWebhookTarget()`
(docs/MODULES.md → Connections); a module that called `token()` must move to
those. Sites on their own `STRIPE_SECRET_KEY` see no change, and that stays the
way to use an existing Stripe account (docs/STRIPE.md §2).

**Removed in 2.4.** Automatic updates no longer use a personal access token
or repository settings. Once GitHub is connected, delete these if you set
them; nothing reads them any more:

| Removed                                                                                          | Where it was                           |
| ------------------------------------------------------------------------------------------------ | -------------------------------------- |
| `MOD_OPS_TOKEN`, `DREAM_LICENSE_KEY`                                                             | repository secrets                     |
| `GITHUB_OPS_TOKEN`, `GITHUB_REPO`, `DREAM_LICENSE_KEY`, `MOD_CATALOG_URL`                        | Vercel env / `.env`                    |
| `MOD_AUTO_UPDATE`, `MOD_AUTO_MERGE`, `KIT_AUTO_UPDATE`, `MOD_REGISTRY_FIRST`, `KIT_UPSTREAM_URL` | repository variables                   |
| "Allow auto-merge"                                                                               | repository settings (no longer needed) |

The private `module-uploads` storage bucket is no longer used (ZIP installs
are CLI-only); it is left in place because Supabase doesn't allow deleting a
bucket from a migration. Delete it from the dashboard if it's empty.

**Also in 2.5 — background work, billing and data at scale.** The update
needs nothing from you to keep working; these are the leftovers you can clean
up once it's live:

| What changed                                                                                                                                                                                                                                                                   | What to do                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scheduled work runs on **Supabase Cron** (installed by the migrations), not Vercel Cron: the app stores its URL and a cron secret in Supabase Vault when it boots. `CRON_SECRET` is optional (derived when unset).                                                             | Nothing. /cms-setup/services → **Scheduled jobs** shows whether Supabase reaches the app.                                                                             |
| The kit ships **no edge functions**: billing, account deletion and reminders run in the app. A leftover `reminders-process` pg_cron job is removed by the reminders migration.                                                                                                 | `supabase functions delete billing-stripe-webhook delete-account reminders-process`                                                                                   |
| **One Stripe webhook** (`/api/mod/billing/stripe/webhook`), registered through the Stripe API within the hour once `STRIPE_SECRET_KEY` is set (docs/STRIPE.md §4). The same hourly check then **disables** this install's two old endpoints, so events aren't processed twice. | After the new one shows a successful delivery in Stripe, delete the two old (disabled) endpoints, and remove `STRIPE_WEBHOOKS_ENDPOINT_SECRET` (deprecated, ignored). |
| Removed CMS fields `likeCount` / `commentCount` and the unused `device-tokens` collection. Their columns/table stay for one release (expand/contract), so a revert is safe.                                                                                                    | Nothing; a later release drops them (a `dream:contract` step that waits for your review).                                                                             |

Also in 2.5:

- **2.4.0 doesn't contain any of this.** 2.4.0 is the updates release (Meet
  Dream AI, first install); 2.5.0 is the first release with the schema work.
  Each goes out on its own, so a problem in one can't hide behind the other.
- **No workflow changes.** Supabase's database advisors run inside
  `pnpm test:rls` (`scripts/db-advisors-ci.sh`): strict in the kit's own
  repository, advisory in your app, so a module's advisor warning never fails
  your kit updates. `pnpm db:advisors` is still the strict local check. Kit
  updates keep out of `.github/workflows` where they can, because a change
  there always waits for your review.
- **Module housekeeping registers itself.** Modules that shipped a
  `mod_<slug>_housekeeping()` before 2.5 (CRM 1.3, client portal 0.2, …) are
  registered for the hourly retention run by a 2.5 migration, and the kit
  revokes API access to every registered housekeeping function.
- **Clones with their own `vercel.json`:** take the kit's version (no `crons`;
  Supabase Cron schedules everything) and keep your own settings such as
  `regions`. Keeping the old crons runs notification dispatch and the daily
  report twice.
- **Payload migrations follow expand/contract too.** The lint and the
  automatic-merge check now read the `up()` of Payload `.ts` migrations
  (from 2.5 on). If your app dropped or renamed something in its own older
  migration, list that file in `supabase/migration-safety.allow.json` (a JSON
  array of repo-relative paths) instead of editing the migration.
- **Large tables:** 2.5's new indexes are built at boot without
  `concurrently`, which briefly blocks writes to those tables. That's fine for
  young apps; if yours has millions of chat messages or notifications, apply
  the 2.5 migrations in a quiet hour (`supabase db push`) before merging.
- **Vercel Deployment Protection:** if you protect production deployments, turn
  on **Protection Bypass for Automation**. The app keeps that secret in Supabase
  Vault so Supabase Cron can still reach it.

The rest of this guide is the same routine done by hand. (By hand you can merge
a release tag the same way: `git fetch upstream tag vX.Y.Z` then
`git merge vX.Y.Z`. Merging `upstream/main` also works, but gets unreleased work.)

### How kit releases work (maintainers)

Kit releases are made by `.github/workflows/release.yml` in the kit repository:

1. Bump `version` in the root `package.json` (`KIT_VERSION` follows; a unit test
   keeps them equal) and merge it to `main`.
   - **Billing changed since the last tag?** (`modules/billing*`, the Stripe
     adapter, or a `stripe` / `@stripe/*` package.) Tag `vX.Y.Z-rc.N` first and
     run the live Stripe check against a licensed staging site before the stable
     tag: `tooling/web-e2e/live/stripe-connect.live.spec.ts`, headed (steps in
     `tooling/web-e2e/README.md`). CI covers the kit against a fake
     meetdream.com (docs/STRIPE.md §9); this is the one check of real Stripe,
     real hosted onboarding and the real meetdream.com. If `stripe` was bumped,
     also update meetdream.com's Connect endpoint API version (docs/STRIPE.md §8).
2. Tag the merge commit `vX.Y.Z` and push the tag. Use `vX.Y.Z-rc.N` first to
   publish a release candidate (a GitHub pre-release; apps never receive it).
   Can't push tags (a sandboxed agent, say)? Run **Release** by hand instead:
   Actions → Release → Run workflow on `main` with the tag name, or
   `gh api -X POST repos/<owner>/<repo>/actions/workflows/release.yml/dispatches -f ref=main -f inputs[tag]=vX.Y.Z-rc.N`.
   It tags the commit it runs on, then does the same steps.
3. The workflow checks the tag matches the version, runs the full CI suite with
   the E2E against a production build (`next build && next start`), then
   attests the source archive and publishes the GitHub Release. Apps only
   see the release from then on, so a tag whose run is still going (or
   failed) is never offered.

Until the first `vX.Y.Z` release exists, the daily check reports "No kit release
yet" and opens nothing.

---

## One-time setup — add the kit as a remote

Your fork has GitHub's built-in "upstream" relationship, but the CLI merge flow
needs a **named git remote** pointing at the kit:

```bash
git remote add upstream https://github.com/vpv-group/dream-starter-kit.git
git fetch upstream
```

Do this once per clone. `origin` stays your fork; `upstream` is the kit you pull from.

---

## Which starting situation are you in?

How you created your repo decides whether you already share history with the kit.
**Detect it** — from your default branch (e.g. `main`):

```bash
git merge-base main upstream/main
```

- **Prints a commit SHA → SHARED HISTORY.** You used GitHub's **"Fork"** button. A
  plain merge already works as a normal three-way merge — skip straight to
  [The routine](#the-routine-every-update). You're done with setup.
- **Prints nothing / exits non-zero → UNRELATED HISTORY.** You used **"Use this
  template"**, or cloned + `rm -rf .git && git init`, or started from a squashed
  "Initial commit" snapshot. Git has **no common ancestor**, so a plain
  `git merge upstream/main` fails (`refusing to merge unrelated histories`). Fix it
  **once** with the baseline merge below.

### Baseline merge (unrelated-history repos only, run once)

```bash
git checkout main
git merge upstream/main --allow-unrelated-histories
# resolve any conflicts, then:
git commit
```

> **This is nearly conflict-free if your tree already closely matches a known
> upstream commit.** Git diffs against an _empty_ tree for the common base, so
> files that are byte-identical on both sides merge cleanly — conflicts arise
> **only** on files whose content genuinely differs (your branding, your README,
> anything you edited). Resolve those with the same hotspot rules below.

After this single merge, `upstream/main` becomes a **real ancestor** of your `main`.
From now on `git merge-base` resolves, and **all** future updates are ordinary
three-way merges — you never pass `--allow-unrelated-histories` again.

---

## The routine (every update)

Once history is shared, every sync is the same four-step loop:

```bash
git fetch upstream
git checkout -b sync/upstream-$(date +%Y-%m-%d)   # branch off your main
git merge upstream/main                            # real conflicts ONLY where you
                                                   #   edited the same lines the kit did
# resolve conflicts (see hotspots below), then run the gates
# (mod:align first: installed modules onto the release's shared versions):
pnpm mod:align && pnpm install && pnpm typecheck && pnpm lint && pnpm test
# open a PR from sync/upstream-YYYY-MM-DD into your main
```

That's it. Because you share history, the merge only surfaces conflicts on lines
**you** changed that the kit **also** changed — everything else fast-forwards in.

### Critical — do NOT squash sync PRs

Land the sync PR with a **merge commit** or a **rebase/fast-forward** — never
"Squash and merge."

> Squashing flattens the merge commit that records `upstream/main` as an ancestor.
> Lose that commit and git forgets you share history: your next `git merge-base`
> comes up empty and you're back to `--allow-unrelated-histories` and a wall of
> phantom conflicts. **One squash undoes the whole setup.**

Set your fork's merge method accordingly (GitHub → repo **Settings → General →
Pull Requests**: allow merge commits / rebase merging), or just remember to pick a
non-squash method **on sync PRs specifically**. Feature PRs inside your own fork can
squash freely — this only matters for PRs that carry an upstream merge.

---

## Finishing an update

An update PR labeled `dream-update-conflicts` builds and runs its checks, but
the release changed some files your app had changed too. What it couldn't
merge is in `.dream-update/conflicts/`, one entry per file:

| File               | Kit update (your version is in the PR)            | Module update (the release's version is in the PR) |
| ------------------ | ------------------------------------------------- | -------------------------------------------------- |
| `<file>.patch`     | the release's change to the file (base → release) | —                                                  |
| `<file>.release`   | the release's whole file (no common ancestor)     | —                                                  |
| `<file>.deleted`   | the release deletes the file                      | —                                                  |
| `<file>.app.patch` | —                                                 | your app's own edit (base → yours) to re-apply     |

To finish it, on the PR's branch:

1. For each entry, bring in what you want: `git apply --3way <file>.patch`
   (or `.app.patch`), or merge it by hand. Keep the app working: your
   customizations and the release's new behavior both matter.
2. Delete `.dream-update/`.
3. If you touched a `package.json`, a migration or a module, regenerate:
   `pnpm install`, `pnpm mod sync`, `pnpm db:gen-migrations`,
   `pnpm db:reset`, `pnpm db:gen-types`, `pnpm cms:gen-types`,
   `pnpm cms:gen-importmap`.
4. `pnpm typecheck && pnpm lint && pnpm test`, then push. Remove the
   `dream-update-conflicts` label: the update merges itself once checks pass.

Never merge an update PR while `.dream-update/` is in it or its checks are
red: the merge job refuses either way. An AI coding agent can do all of
this; give it the PR link and this section.

### Claude finishes it for you

With **Let Claude finish updates automatically** on (/admin → Updates, right
after Merge updates automatically), the `finish` job in `module-ops.yml`
does the steps above on GitHub whenever an update PR has records in
`.dream-update/` or a failing check. It runs Claude Code through **your own
Vercel AI Gateway** (the `AI_GATEWAY_API_KEY` GitHub Actions secret; usage
shows in your AI Gateway dashboard), pushes its fix, and the checks run
again. Meanwhile /admin just shows the update as **in progress**.

- The setting is on by default once the repository has the
  `AI_GATEWAY_API_KEY` secret (Settings → Secrets and variables → Actions;
  create the key in Vercel → AI Gateway → API keys).
- It tries twice on its own. After that, or without a key, the update shows
  **Needs attention** with **Finish update**: Let Claude finish it,
  GitHub Copilot (the prompt is copied; paste it as a comment on the PR),
  Claude Code, Cursor or Codex (they open on your computer with the prompt
  filled in), or Copy prompt.
- When a choice is yours (keep a customization or take the release's
  version), Claude asks instead of guessing: **Answer questions** opens
  them beside /admin in the assistant, and your answers go back to Claude.

---

## Conflict hotspots

Most conflicts cluster in a handful of predictable places. Handle each by its kind,
not line-by-line:

- **Generated files — REGENERATE, never hand-merge.** Take _either_ side, then
  rebuild:
  - `packages/cms/src/payload-types.ts` → `pnpm cms:gen-types`
  - Supabase types (`packages/api`) → `pnpm db:gen-types`
    Both scripts pipe their output through `prettier --write`, so the regenerated
    files already pass `pnpm format` (raw generator output uses single quotes / no
    semicolons and would fail CI's `format` job). If a regenerate still shows a diff
    with no real type change, your clone predates that — pull the kit's
    `package.json` scripts rather than discarding or hand-formatting the file.
- **Migrations are append-only.** Never edit a shipped migration; **keep BOTH
  sides'** migration files (yours _and_ the kit's new ones). After merging, run
  `pnpm db:reset` to apply the combined sequence, then `pnpm db:gen-migrations` if
  the runtime-bundle JSON drifted (drift fails `pnpm test`).
- **Env — reconcile both halves.** A new kit var means editing **both**
  `.env.example` **and** the zod schema in `packages/config`. Take both sides' new
  vars; keep your own values in your local `.env` (which isn't committed).
- **`pnpm-lock.yaml` — don't hand-merge.** Take either side, then regenerate with
  `pnpm install`.
- **Files apps often customize:** the Expo layouts
  (`apps/expo/src/app/_layout.tsx`, `(app)/_layout.tsx`), `.env.example`,
  `docs/ERD.md`, the web layout and `payload.config.ts`, the kit's E2E specs
  in `tooling/web-e2e`, and `.github/workflows/*`. Keep both sides' intent:
  the kit's new providers or env vars **and** yours.
- **A file you deleted that the release changed** (modify/delete): it stays
  deleted, and the release's change is recorded as `<file>.patch`. Delete the
  record if you still don't want the file.

---

## Files you intentionally diverge on

Branding, your own CI workflows, your README — files you've rewritten and never want
upstream to clobber. Pin them with a **merge driver** so upstream edits are silently
ignored:

```bash
# .gitattributes (committed — applies the driver to these paths on merge)
README.md          merge=ours
.github/workflows/** merge=ours
apps/expo/app.config.ts merge=ours
```

```bash
# enable the driver — per-clone, NOT committed (git has no built-in "ours" driver)
git config merge.ours.driver true
```

> **Caveat — `merge=ours` only covers content conflicts on files present on both
> sides.** It does **not** cover **modify/delete**: a file you _deleted_ that
> upstream later edits still raises a modify/delete conflict. Resolve those by
> re-deleting (`git rm <file>`). And remember the `git config` line is **local to
> each clone** — re-run it after a fresh clone, and tell collaborators to as well.

---

## Post-merge validation

Before you merge the sync PR, prove the combined tree actually works:

```bash
pnpm mod:align        # installed modules onto the release's shared versions
pnpm install          # reconcile the lockfile
pnpm db:reset         # apply the merged migration sequence (+ cms:migrate)
pnpm cms:gen-types    # regenerate Payload types
pnpm db:gen-types     # regenerate Supabase types
pnpm typecheck && pnpm lint && pnpm test
pnpm test:rls         # ONLY if the merge touched schema or RLS (needs supabase start)
```

These are the same gates the kit's own CI runs (see [`CLAUDE.md`](../CLAUDE.md) →
Commands). Green here means the merge is safe to land.

---

## Alternative — cherry-pick a single urgent fix

Need one specific upstream fix _now_, without a full sync? Cherry-pick it — it's
patch-based, so it works **even across unrelated histories** (no baseline merge
required):

```bash
git fetch upstream
git log upstream/main --oneline      # find the commit
git cherry-pick <sha>
```

This doesn't establish shared history (only a real merge does that), so it's a
stopgap, not a substitute for the routine — do a proper sync when you can.

---

## Doing this with Claude Code

If you run Claude Code in your fork, just ask it to _"sync with upstream"_ — the
routine, hotspots and the no-squash rule are encoded in [`CLAUDE.md`](../CLAUDE.md)
(→ **Staying current with the kit (upstream sync)**), so the agent follows the same
steps, regenerates the right files, and runs the gates before opening the PR.
