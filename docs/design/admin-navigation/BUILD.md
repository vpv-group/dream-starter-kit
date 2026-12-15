# Admin redesign: build log

The build of [PLAN.md](PLAN.md), following the wireframes on page 2 of
[meetdream.com wireframes](https://claude.ai/artifact/1kcXppMeTL88yy37Yi4XSR)
(W1–W33, phone M1–M5, tablet T1–T2). One commit per phase on
`claude/eager-gates-yz34xr`.

## Rules for every phase

- Payload components and Payload CSS only in `/admin`. Colors and fonts come
  from the published `theme-settings` global through Payload's CSS variables.
- No stored-data changes in this run: URL slugs stay as they are, and no
  content collection moves into a module. From phase 8, additive Payload
  migrations (a new column, table or option) are allowed.
- Each phase starts by proving its riskiest unknown on a real page ("Prove
  first" below), and ends green on `pnpm typecheck && pnpm lint && pnpm test`,
  with screenshots at 1440, 810 and 390 px in light and dark.
- After a change under `modules/` or to a manifest: `pnpm mod sync`. After a
  Payload schema change: `pnpm cms:gen-types` and `pnpm cms:migrate:create`.
  After adding a component path to the Payload config:
  `pnpm -F @acme/nextjs payload generate:importmap`.

## Phases

| #   | Phase                             | Wireframes         | Status |
| --- | --------------------------------- | ------------------ | ------ |
| 0   | Adopt the plan                    | —                  | Done   |
| 1   | One theme for `/admin`            | W25, dark frames   | Done   |
| 2   | Sidebar and sections              | W1, W2, W5, M1     | Done   |
| 3   | Families, tabs and the Users page | W11–W16, M3–M5, T1 | Done   |
| 4   | Home and alerts                   | W6–W10, M2, T2     | Done   |
| 5   | Settings hub and module pages     | W20–W24            | Done   |
| 6   | Saved views and Group By          | W11, W27           | Done   |
| 7   | Responsive and accessibility pass | M1–M5, T1–T2       | Done   |
| 8   | Moderation                        | W17                | Done   |
| 9   | Record actions                    | W18, W19, W33      | Done   |
| 10  | Version history                   | W30                | Done   |
| 11  | AI Agents                         | W32                | Done   |
| 12  | View as User and Payload settings | —                  | Done   |

### Phase 1 — One theme for `/admin`

Prove first: an unlayered `<style>` from the provider beats Payload's
`@layer payload-default` variables in both modes, with no flash in dark mode.

- `lib/theme/payload-theme.ts#themeToPayloadCss`: the elevation scale, text,
  background, input and border variables, the error scale (from `destructive`),
  the success scale (from `primary`), fonts, radius and focus outline, for
  `:root` and `html[data-theme='dark']`; Payload's primary-button variables
  from `primary` (PLAN §13.2).
- Contrast guard: a mode that fails 4.5:1 falls back to Payload's defaults.
- Shared `lib/theme/fonts.ts` for the front end and the admin.
- Theme Settings › Admin tab: Admin Colors, Preview in Admin, contrast result.
- `admin-theme.ts` (the fixed palette) is removed.
- Kit admin components carry their own plain-CSS file in
  `@layer payload-default` (the repo has no Sass, so Payload's breakpoints are
  written as plain media queries: 400, 768, 1024, 1440 px).

Result: proven on real pages in light and dark. The `--theme-success-*` scale
comes from `primary`, so success pills, the focus glow and the primary button
carry the brand. Text selection keeps Payload's color (it reads Payload's raw
`--color-success-250`, not a theme variable).

### Phase 2 — Sidebar and sections

Prove first: `admin.group: false` keeps a child's routes and drops its nav
link; an `admin.hidden` function hides a disabled module's collection.

- Section registry with `inSection()` / `childOf()` in `@acme/mod-kit`.
- Title Case labels and section placement for core collections and globals.
- Manifest placements and generator support; `pnpm mod sync` rejects unknown
  groups.
- Nav model: zones, order, parent highlighting, disabled modules, count pills
  on links and summed on closed groups.
- Core and billing badges; Background Jobs under System; the gear menu.

Result: proven on real pages. Lessons (`childOf("series")`) keeps its list
and edit pages and lights Series in the sidebar; a module switched off on its
Modules row drops out of the nav and its routes. The admin-only label and
placement changes make no schema diff.

- A module places its collections with manifest `admin.section`
  (`placeModuleCollections` in the generated payload registry), not per
  collection in the manifest: one collection that belongs elsewhere uses
  `inSection()` itself (docs → Content).
- Carried into later phases: the **Updates** count pill arrives with the
  attention API (phase 4); **Private Feeds** (People) and **Tag Groups**
  (Content) stay as links until phase 3 moves them into the Users tabs and the
  Categories family tabs; **All Settings** joins the gear menu in phase 5.
- Below 1441 px Payload starts with the sidebar closed (its own behavior), so
  the sidebar spec runs at 1600 px.

### Phase 3 — Families, tabs and the Users page

Prove first: regrouping fields into tabs makes no schema diff; a tab hidden by
`admin.condition`; a join's Add New drawer for a child collection; a Payload
`Modal` opened from the document controls.

- `FamilyTabs` above sibling lists (Categories, Space Groups, Navigation).
- Series tabs with Lessons, Episodes and Videos by kind.
- Users tabs: Profile, Contact, Preferences, Tags, Subscriptions (from the
  billing module), Enrollments, Private Feeds; a tidy side panel.
- Change Password button and modal; Send Reset Email Instead.

Result: proven on real pages, and `pnpm cms:migrate:create` reports no schema
change (fields only moved between unnamed tabs and the side panel; the new
tabs hold joins).

- **Users**: Profile · Contact · Preferences · Tags · Enrollments · Private
  Feeds, then module tabs (billing's Subscriptions, through a collection tab
  with `target: "core"`). Side panel: Avatar, Roles, Account Status, Last
  Active and a closed Technical group. The Stripe Customer ID stays a core
  field (Technical) in this run: moving a stored column into a module is a
  data change.
- **Create New** asks for the invite's email above the tabs, because the
  email now lives on the Contact tab and an invite needs nothing else.
- **Change Password**: a Payload `Modal` from `beforeDocumentControls`; in the
  ⋯ menu below 768 px. "Send Reset Email Instead" confirms inside the same
  modal, then emails a one-time `token_hash` link
  (`/api/cms/user-password-reset`).
- **Series**: tabs by kind with `admin.condition`; the SEO plugin's fields are
  placed by hand so they get a tab.
- **Family tabs** in the list's description slot, with Payload's own tab
  classes; **parent breadcrumbs** on lessons, spaces, enrollments and private
  feeds.
- **Navigation → iOS & Android App** is a custom view at
  `/admin/navigation/app`, not the global's own route: the editor saves
  drafts and publishes by itself, and Payload's document controls on a global
  page would be a second, competing set of Save buttons.

### Phase 4 — Home and alerts

Prove first: a dashboard widget from a module package renders after
`generate:importmap`; `defaultLayout({ req })` branches on roles.

- Attention, setup and widget types in `@acme/mod-kit`; module providers.
- Home widgets on Payload's modular dashboard.
- Alerts bell, popup and `/admin/alerts`; one critical bar in the header.

Result: proven on real pages. Home is Payload's own dashboard
(`admin.dashboard`), so Edit Dashboard, Add Widget and Reset Layout come for
free, and the default layout is computed per request (admin or other staff;
the setup guide only while something is left to do; no widgets of a disabled
module).

- **Modules supply data, the kit draws.** A module's tiles and card are
  listed in its manifest (`admin.home`) and filled from `./admin-server`
  (`homeStats`, `homeCard`), next to `attention` and `setupSteps`. No module
  ships React or CSS into the admin, so nothing but Payload's components can
  reach it. PLAN §18.2 had modules registering widget components; that
  arrived in kit 2.13 as manifest `dashboard.admin` (a Payload widget whose
  component comes from the module's `./admin` through `ModComponent`;
  `moduleWidget()` in `lib/admin/home-widgets.ts`).
- **Alerts** are gathered in `lib/admin/attention-server.ts` (the kit's own
  plus `modAttention`), as the signed-in person, cached a minute. Snoozing is
  per person, in Payload preferences; a critical alert can't be snoozed.
- **The bar above the page** shows one critical alert, otherwise the
  existing Updates bar: never both.
- **Updates** now has its count pill in the sidebar (deferred from phase 2).
- `FinishSetupRow` is gone: Connect GitHub is a setup step and an alert.
- Not built here (then): the AI Assistant widget (PLAN §18.4; since built as a docked panel, see AI Assistant below) and
  `billing:stripe-disconnected` / `billing:webhooks-failing` as critical
  alerts. A site that hasn't connected Stripe yet isn't broken, so that is a
  setup step; failing webhooks needs the adapter to record failures first.

### Phase 5 — Settings hub and module pages

- `/admin/settings`, `/admin/connections`, `/admin/modules/:slug` and
  `/admin/modules/:slug/settings`.
- Modules list columns and the Install Module action.
- Billing and Stripe admin panels rebuilt with Payload components; Tailwind
  removed from the admin; a lint rule keeps it out.
- Module pinning in the sidebar.

**Part a (done): the pages.** All Settings, Connections and a page per
module, the Modules list's Type column, and the confirmation before a module
is turned off.

- A module's **Settings** stays the module's row in the Modules collection:
  Payload's own document page, with drafts of nothing, validation, access
  and the API tab for free. `/admin/modules/<slug>/settings` redirects
  there, and the module's tabs (Overview · its lists · Settings) sit on top
  of both pages, so it reads as one place. Rehosting Payload's document view
  at another address would mean copying it.
- The **module page** is drawn by the kit from what a module already
  declares (alerts, Home tiles, lists, connectors). PLAN §21.1 let a module
  supply its own body; nothing needs that yet.
- **Connectors** report their state with `connection` from `./admin-server`.
  Stripe does; Slack and Sendblue show no status until they do.
- A module card's status line is its version and its alerts, not a separate
  `settingsSummary` export (PLAN §20.1): the alerts already say what matters.

**Part b (done): Payload-only styling and pinning.**

- The billing and Stripe settings panels are rebuilt with Payload's
  `Button`, `Pill` and `Banner` and the kit's `kit-panel` classes
  (`payload/components/modules/panel.css`, loaded by the wrapper that mounts
  every module's settings component). Same actions, same test ids; labels
  are Title Case now.
- Tailwind is gone from the admin: `(payload)/custom.css` no longer imports
  it or scans for classes, and the shadcn token bridge is removed from
  `payload-theme.ts`. A lint rule (`tooling/eslint/base.ts`) rejects
  `@acme/ui` and `~/components/ui` under `src/payload/components` and a
  module's `src/admin`.
- **Pinning**: Pin to Sidebar / Unpin on a module's page, for modules with a
  sidebar group of their own. Pinned groups come first under "Pinned", in
  pin order; kept in that person's preferences (`nav-pins`). A module's own
  group now starts with **Overview** (its page).

### Phase 6 — Saved views and Group By

- Query presets and `groupBy` on lists; seeded shared presets.
- Subscriptions stats row.

Result: proven on real pages. The one schema change of this run: a Payload
migration that adds Payload's `payload_query_presets` tables (new tables
only; nothing existing is altered).

- **Saved views** are on the kit's own lists (`SAVED_VIEW_COLLECTIONS`). The
  list of collections is a stored enum on Payload's presets table, so a
  module's collection can't simply opt in from its manifest (PLAN §23.1): it
  joins when the module ships that enum change in its own Payload migration.
  Billing's lists therefore have Group By and the numbers row, not Presets.
- **Sharing**: Payload's Only Me / Everyone / Specific Users, plus "Admins"
  for who may change or remove a view, which is how the seeded views are
  kept. Everyone who can open /admin is staff, so "Everyone" is the "Staff"
  option PLAN §23.1 asked for.
- **Numbers above a list** come from a module's `listStats`
  (`./admin-server`); the kit draws them (`ModuleListStats`). Billing shows
  Active, Trialing, Canceling and Past Due above Subscriptions.
- The kit's collections that have folders keep their original order in the
  config (Media first): it is the order of a stored enum, and the phase 4
  reorder would have rewritten that column.

### Phase 7 — Responsive and accessibility pass

- Playwright projects for phone, tablet and desktop; accessibility checks.

Result: `tooling/web-e2e/src/admin-responsive.spec.ts` visits every screen
built in this run at 390, 810 and 1440 px, in light and dark: each shows its
heading, fits the width with no sideways scrolling, and logs no page error.
At desktop width the kit's own regions pass axe's WCAG A/AA checks.

- **Found and fixed:** muted text (`--theme-elevation-500` on a card) and
  inactive family and module tabs (Payload's half-opacity tab style, used
  here on links) were under 4.5:1 in light mode. Muted text in the kit's
  admin styles is now `--theme-elevation-650`, and inactive link tabs use
  that color at full opacity.
- **One spec, a width matrix**, in the Chromium project, instead of separate
  iPhone and iPad projects: those devices default to WebKit, and the kit's
  setup installs Chromium only.
- **Left as Payload has it:** the sidebar's group labels and our "Modules" /
  "Pinned" labels use Payload's own label color (`--theme-elevation-400`),
  so they match; axe is scoped to the kit's regions, not Payload's chrome.

### Foundation check (phases 0–7, with `main` merged)

The whole web E2E suite after a fresh `pnpm db:reset`: 86 passed, 3 skipped
(the real-Stripe Checkout cases, which need a test-mode key), 0 failed. Three
existing specs now look for Home's heading instead of a sidebar link in a
closed group, and the updates spec waits longer for the ops route's first
compile.

### Phase 8 — Moderation

- Reports: **Resolve** / **Dismiss**; ⋯ **Remove Content** and **Suspend
  User**, each behind a confirmation naming the content; status read-only.
- Comments: **Approve** / **Hide** on the page and for selected rows; saved
  views Pending and Hidden; a pill and an alert for pending comments; Site
  Settings › Community › **Comments Need Approval** (its own global).

Prove first: an action that saves the open document on the server shows on
the form without a stale-data warning. Payload's form replaces its state when
the server sends a new one, so `router.refresh()` after the action is enough
(Payload's own stale-data reload does the same).

Result: proven on real pages. Every action goes through one staff route,
`/api/cms/moderation` (admins and editors), and runs as that person with
`overrideAccess: false` (`lib/admin/moderation.ts`), so Payload's access rules
decide exactly as in the form. Additive schema only: a `suspended`
resolution option and a small Community global (see "Final check" below for
why the setting isn't on Site Settings).

- **Labels, not data:** comments keep the stored `spam` value; /admin calls
  it Hidden.
- **Members read their own comments in any status** (`approvedOwnOrStaff`),
  so a Pending comment can show to its author as awaiting approval. The app
  has no member comment screens yet; the rule is ready for them.
- **Suspended and banned members can't post or comment**
  (`refuseBlockedMembers` on comments and community posts). Staff are never
  blocked. Signing in is unchanged: the SSO bridge only admits staff today.
- **Report side panel:** a Reported Content card (text, author, In Trash,
  other reports on the same content) instead of the drawn Details · Target ·
  History tabs.
- Spec: `tooling/web-e2e/src/admin-moderation.spec.ts`.

### Phase 9 — Record actions

- Plans: Save asks before a price change creates a new provider price; ⋯
  Resync with Payment Providers.
- Push Notifications: a lock-screen Preview and Send Test to Me.
- Background Jobs: Retry on a failed job and for selected rows; saved views
  Failed and Waiting; the columns that matter.

Prove first: a component from a module package uses Payload's hooks inside
/admin. It didn't at first: pnpm gives each workspace package its own peer
variant of `@payloadcms/ui` (they differ in `next`'s optional peers), and a
second copy has its own React contexts, so `useConfig()` came back empty.
`next.config.js` now pins `@payloadcms/ui` to the app's copy for Turbopack
and webpack; after that the billing component works.

Result: proven on real pages.

- **A module places its own components** (manifest `admin.components`,
  `adminComponents` from `./admin`, `modAdminComponent(slug, name)` from
  `@acme/mod-kit/payload`), through one host wrapper (`ModComponent`) and the
  generated registry, so Payload's import map never names a module. Billing
  is the first to use it. Billing's version and `kitCompat` move with the
  next kit release.
- **Provider-neutral copy:** billing core says "payment providers", never
  Stripe; the Stripe tab still names Stripe.
- **Send Test to Me** reads the editor's own push tokens with their own
  Supabase session, so it can't reach anyone else's devices, and sends what
  is in the form, saved or not.
- **Retry** queues a fresh copy of the job (same task, input and queue) and
  removes the failed one: Payload's own re-run gives a job with no retries
  left only one more attempt. One additive migration adds Background Jobs to
  the saved views' list of collections.
- Spec: `tooling/web-e2e/src/admin-record-actions.spec.ts` (a failed job
  can't be made through the API, so the retry itself is covered by unit
  tests and was checked by hand on a real failed job).

### Phase 10 — Version history

- Versions (the last 20) on Site Settings, Authentication, Profile Fields
  and AI Settings, and per document on Plans and Coupons; admins read them.
- Last Changed By on each, because Payload's versions don't record the
  editor.

Prove first: turning versions on for a global and a module collection makes
only new tables and one new column each. It does: the core migration
(`admin_history`) and billing's own (`mod_billing_plan_coupon_history`, made
with `pnpm mod payload-migrate`) only create version tables and add
`last_modified_by_id`; existing rows keep working and get their first
version on their next save.

Result: proven on real pages.

- **Site Settings has versions but no Last Changed By** (see "Final
  check").
- **Last Changed By is shown, not hidden:** a read-only field in the side
  panel, so the current editor is visible as well as each version's.
- **Modules has no history.** Every module adds its own settings columns to
  that collection, so a versions table would have to change in step with
  each module's own migrations; one shipped before this would break saving
  its settings. Left for when modules can declare it.
- **Restores run hooks:** the Authentication and Plans/Coupons descriptions
  say what a restore does, since Payload's restore dialog has fixed text.
- **A plan save can make two versions** (the save, then the provider sync
  writing back its ids), so 20 versions cover about ten edits.
- Spec: `tooling/web-e2e/src/admin-history.spec.ts`.

### Phase 11 — AI Agents

- `/admin/ai-agents` under Channels (admins), only once `MCP_JWT_SECRET` is
  set: status pill, the `/mcp` address with Payload's copy button, the
  connected clients, Revoke behind a confirmation.

Prove first: there is enough stored to list connections without a schema
change. There is: a live refresh token (not revoked, not rotated, not
expired) is a connection, keyed by client and person, and the newest one's
creation is when it last refreshed its access. No migration.

Result: proven on real pages.

- **Last Used** is the last refresh, not the last tool call: access tokens
  are stateless JWTs checked without a database read, so a call isn't
  recorded. A client refreshes about hourly while in use.
- **Revoke ends refresh tokens only.** An access token already issued stays
  valid until it expires (one hour); the confirmation says so. Checking
  every call against a revocation list would add a database read per tool
  call.
- Spec: `tooling/web-e2e/src/admin-ai-agents.spec.ts`. Without a secret it
  checks the page and link don't exist; with one it lists a connection and
  revokes it. CI sets no MCP secret, so the second case runs locally.

### Phase 12 — View as User and Payload settings

- **Done:** GraphQL is off (`graphQL: { disable: true }`: the kit mounts no
  GraphQL route, so this only skips building its schema at boot; generated
  types and the database are unchanged). Live Preview offers Phone 390,
  Tablet 810 and Desktop 1440 (`lib/preview.ts`).
- **View as User, read-only** (decided after the spike, see below): Users
  → ⋯ **View as User** (admins, member accounts only) opens
  `/admin/view-as/:id`, a page in /admin of what that member sees: account
  (email, phone, status, sign-up and last sign-in), profile, tags,
  workspaces, saved items, community posts, enrollments and their latest
  comments, with a link to billing's own support view for their plan. It
  never signs in as the member and changes nothing: data is read on the
  server (`lib/admin/view-as.ts`, service-role client, admins only) and each
  view is written to the audit log (`admin.view_as_user`). Staff accounts
  are refused.

  The spike: the plan's separate impersonation cookie, read by the app's
  server, doesn't work here. The app's shared hooks (`@acme/app`) read and
  write Supabase from the browser with the browser's own session, and
  password and email changes call `auth.updateUser` from the browser, so a
  server-only cookie gives a mixed view, and handing the member's session
  to the browser would let it change their password or email with nothing
  on the server to stop it. Vincent chose the read-only view in /admin.

- No "Allow View as User" switch: the page shows nothing an admin can't
  already open on the Users page and billing's support view, and Site
  Settings can't take new columns (see "Final check").
- Spec: `tooling/web-e2e/src/admin-view-as.spec.ts`.

### Final check (phases 0–12)

A fresh `pnpm db:reset` failed in an early data migration,
`20260827_194500_move_legal_docs`: it reads Site Settings through Payload's
Local API, which selects the current config's columns, and this branch had
added two (Comments Need Approval, Last Changed By) that a fresh database
doesn't have yet at that step. The same migration already rewrites
Authentication with plain SQL for this reason. Shipped migrations aren't
edited, so instead:

- Comments Need Approval moved to its own **Community** global (Settings).
- Site Settings keeps its history but not Last Changed By.
- This branch's unshipped Payload migrations were regenerated as one core
  migration (`admin_moderation_history`) and billing's own
  (`mod_billing_plan_coupon_history`); a fresh reset now runs clean.
- docs/CMS.md now says not to add columns to `site-settings`. Changing that
  old migration's Site Settings step to plain SQL would lift the limit; it
  is a shipped migration, so that is a decision for the kit's owner.

## Post-merge audit (after #232)

Every buildable requirement in PLAN.md §1–§29 and every element on the 48
wireframe boards (W1–W39, M1–M5, T1–T2) was checked against `main`. What
was neither built nor recorded above is listed here with the follow-up PR
that covers it (one PR each, all merged in order by Nov 29, 2026, and
released as kit 2.9.0), or marked **Recorded** when it stays out (schema or
larger work not picked for this run). Where a PR built something
differently or left part of a row out, the deviation register below says
so.

| Gap                                                                                                                                                                                                                            | Source                              | Covered by                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- | ----------------------------------------------------------------------- |
| Invite sends Account Name, not Display Name, so the mirror replaces it (bug)                                                                                                                                                   | testing                             | PR 1 ([#233](https://github.com/vpv-group/dream-starter-kit/pull/233))  |
| Admin can't trash their own account; no bulk edit of roles; Supabase User ID copy button                                                                                                                                       | §11.2                               | PR 1 ([#233](https://github.com/vpv-group/dream-starter-kit/pull/233))  |
| "Drafts" saved view on Audio and Photos, which have no drafts (bug)                                                                                                                                                            | §23.1                               | PR 2 ([#234](https://github.com/vpv-group/dream-starter-kit/pull/234))  |
| A disabled module's tabs on other pages stay                                                                                                                                                                                   | §26                                 | PR 2 ([#234](https://github.com/vpv-group/dream-starter-kit/pull/234))  |
| Home widgets show an empty state when their query fails                                                                                                                                                                        | §18.2                               | PR 2 ([#234](https://github.com/vpv-group/dream-starter-kit/pull/234))  |
| `/check-email` hydration error                                                                                                                                                                                                 | testing                             | PR 2 ([#234](https://github.com/vpv-group/dream-starter-kit/pull/234))  |
| Settings and System admin-only; role matrix per section; authors edit their own content; only admins delete permanently                                                                                                        | §20.2, §25, §24 #11, Q9             | PR 3 ([#235](https://github.com/vpv-group/dream-starter-kit/pull/235))  |
| Subscriptions Manage in Billing + ⋯ Open in Stripe; Amount column                                                                                                                                                              | §11.12, Q4, W27                     | PR 4 ([#236](https://github.com/vpv-group/dream-starter-kit/pull/236))  |
| Coupons Code copy, Used, Active columns; Redemptions tab                                                                                                                                                                       | §11.12, Q5, W38                     | PR 4 ([#236](https://github.com/vpv-group/dream-starter-kit/pull/236))  |
| Plans tabs, Interval column, Group By, no bulk price edit; "Was 49900" hint                                                                                                                                                    | §11.12, W18                         | PR 4 ([#236](https://github.com/vpv-group/dream-starter-kit/pull/236))  |
| Users ⋯ Copy User ID, Sign Out Everywhere; list ⋯ Backfill Users; bulk Add Tag, Resend Invites; side panel order                                                                                                               | §11.2, §12.2, M4                    | PR 5 ([#237](https://github.com/vpv-group/dream-starter-kit/pull/237))  |
| Report ⋯ View Target, Copy ID; target card View Profile                                                                                                                                                                        | W17                                 | PR 5 ([#237](https://github.com/vpv-group/dream-starter-kit/pull/237))  |
| Own Change Password and app profile link on Account; `admin.avatar`; title suffix and icons from branding; date format; API tab admins only                                                                                    | §11.26, §13.3, §23.11, §10.3        | PR 6 ([#238](https://github.com/vpv-group/dream-starter-kit/pull/238))  |
| Field tabs on Posts, Pages, Legal, Events, Locations; Posts Scheduled/Mine views and Group By; content list columns (Categories) and Scheduled status                                                                          | §10.3, §11.4, §11.16, W1, W2, W6    | PR 7 ([#239](https://github.com/vpv-group/dream-starter-kit/pull/239))  |
| Series Items column, Group By Kind, Private Feeds tab; Lessons Duration column; Categories Used In column; Group By on Videos, Audio, Photos, Categories                                                                       | §11.6, §11.8, W15, W16, W1          | PR 7 ([#239](https://github.com/vpv-group/dream-starter-kit/pull/239))  |
| Relationship pickers as drawers; Media list action, copy URL, columns; Forms tabs, Copy Embed Code; Reviews owner-response tab                                                                                                 | §11.9, §11.11, §11.15, §24 #9       | PR 7 ([#239](https://github.com/vpv-group/dream-starter-kit/pull/239))  |
| Push tabs and audience reach; Authentication tabs + Send Test Email; AI Settings tabs; Site License panel; Update All confirmation                                                                                             | §11.13, §11.19, §11.21, §11.22, W19 | PR 8 ([#240](https://github.com/vpv-group/dream-starter-kit/pull/240))  |
| Install Module drawer search and filters; Uninstall in ⋯ with typed confirmation and row counts; All Settings status lines and pills; Theme Last Published; Modules Group By                                                   | §11.18, W20, W22, W23, W25          | PR 8 ([#240](https://github.com/vpv-group/dream-starter-kit/pull/240))  |
| `core:license` and `core:seed` alerts; `success` severity; fresh-install Home order and greeting; Background Jobs Error column; seeded views on the remaining lists; Presets on Modules                                        | §18.3, §23.1, W7, W20, W33          | PR 9 ([#241](https://github.com/vpv-group/dream-starter-kit/pull/241))  |
| Config consistency test; Title Case labels; virtual titles (Enrollments, Private Feeds, Reviews, Reports, Subscriptions); indexes on searchable fields; Enrollments Progress column; Navigation editor Add Item and Title Case | §14.6, §24 #5/#6, W13, W16          | PR 10 ([#242](https://github.com/vpv-group/dream-starter-kit/pull/242)) |
| AI Agents MCP-on case in CI; production build check                                                                                                                                                                            | testing                             | PR 11 ([#243](https://github.com/vpv-group/dream-starter-kit/pull/243)) |
| Status pill beside document titles (Users, Reports, Push); Saved By column on Versions                                                                                                                                         | W12, W17, W19, W30                  | PR 12 ([#244](https://github.com/vpv-group/dream-starter-kit/pull/244)) |
| AI Chat overview tiles (Messages, Skills, Channels)                                                                                                                                                                            | W21                                 | PR 13 ([#245](https://github.com/vpv-group/dream-starter-kit/pull/245)) |
| Kit 2.9.0, billing 2.6.0 with `kitCompat >=2.9.0`                                                                                                                                                                              | release                             | PR 14 ([#246](https://github.com/vpv-group/dream-starter-kit/pull/246)) |
| Publish flow for Audio, Photos, Banners, App Onboarding; live preview on Videos                                                                                                                                                | §23.4                               | Recorded                                                                |
| Time zones (`admin.timezones`, `timezone: true`, Events/Push `_tz`)                                                                                                                                                            | §14.5, §23.11, §11.7, §11.13        | Recorded                                                                |
| "Edited by" on Home's Recent Drafts (needs a field on content); Subscriptions Next Attempt (no retry date stored)                                                                                                              | W6, W27                             | Recorded                                                                |
| App Onboarding drag order; Space Groups' Spaces drag order; Theme Settings live preview                                                                                                                                        | §11.14, §11.10, §13.5               | Recorded                                                                |
| Module manifest `admin.views`, `documentTabs`, `family` (no module needs them yet)                                                                                                                                             | §17.3                               | Recorded                                                                |
| Mobile polish (tab edge fade, popup sheet, 44 px checks, fewer columns on phones); screenshot comparisons                                                                                                                      | §15, M3                             | Recorded                                                                |
| Remaining `custom.css` into per-component files                                                                                                                                                                                | §13.6                               | Recorded                                                                |

### Follow-up results (PRs 1–14, #233–#246)

- **Production build** (`pnpm -F @acme/nextjs build`): passes, no warnings;
  the `@payloadcms/ui` single-copy alias holds in production.
- **Fresh database:** `pnpm db:reset` applies every migration, including the
  new saved-views enum values and the search indexes (core and the docs
  module's own).
- **Full E2E against the production build** (`E2E_SERVER=prod`), fresh
  database: 117 passed, 0 failed. Skipped: real Stripe Checkout (no test
  key) and "MCP not set up" (E2E now runs with MCP on; that case is a unit
  test). The first run's one failure (the Background Jobs Error column on an
  empty list) is fixed.
- **Import map:** the Error and Progress cells were missing from the
  generated admin import map, so they rendered nothing in production (the
  jobs override also missed Payload's `error` field inside its tabs). Fixed,
  and the consistency test now fails when any `~/…#Export` component in the
  config has no import map entry.
- **Console and hydration errors:** none on the production build across
  `/check-email`, `/sign-in`, `/` and seven admin pages (the `/check-email`
  hydration error seen on a cold dev compile doesn't occur there).
- **Running the production E2E twice locally:** clear
  `apps/nextjs/.next/cache` between runs. Next's data cache outlives
  `pnpm db:reset`, so a second run reads the first run's cached settings
  (CI always starts empty).
- **Dev push prompt (pre-existing bug, fixed in PR 11):** the counters
  removed in `20261125_233209_indexes_and_counters` kept their columns, but
  nothing declared them, so once `comments` or `community_posts` had rows,
  dev push stopped at an interactive "data loss" prompt and every request
  waited on Payload. `keepContractPendingColumns`
  (`payload/contract-pending.ts`) declares them for dev push only.

## Not in this run

Search (PLAN §23.7), Data Export and CSV import (§23.5, decision Q13),
Redirects (§23.6), rich-text blocks (§23.8), the Workspaces mirror (§11.3),
slug renames (§16) and module extraction (§22). The wireframes for search,
export and redirects (W26–W29, W31) wait with them; W30, W32 and W33 were
built in phases 10, 11 and 9. The AI Assistant is built (below).

## Phone bottom bar (PLAN §15.3, after 2.9.0)

- **What:** Vincent asked for Shopify's mobile admin, using the kit's Liquid
  Glass bar from `/a`. `AdminTabBar` (provider, below 769px):
  - Search, with a sheet of the sidebar's links;
  - Home, Content, People and ☰ (Payload's menu as a sheet, with a Settings
    pill and close);
  - the assistant.
- **Replaces:** the assistant's round button from #251 and Payload's header
  hamburger on phones.
- **Tested:** `admin-tab-bar.spec.ts`, plus `admin-responsive`,
  `admin-assistant` and `admin-nav` (17 passed).
- **Phone clutter pass** (Vincent's follow-up): every admin screen was
  checked at 393px.
  - List headers became the title, one primary button and ⋯
    (`MobileListHeader`).
  - A module page's header buttons fold into ⋯ (`SettingsActionsMenu`).
  - The bar and Home's composer line up with the widgets.
  - The account page no longer pans sideways (it was 60px wider than the
    screen).
- **Deviations:**
  - `admin-tab-bar.css` isn't in `@layer payload-default`. The glass module
    CSS it adjusts isn't layered, and a layered rule would lose.
  - On phones, `mobile-header.css` restyles Payload's list header layout,
    hides its own list buttons and clips `.template-default__wrap`
    sideways. Payload has no slot in the list header, so the kit's buttons
    are portalled into it.
  - On phones, `admin-tab-bar.css` pads `.template-default__wrap` at the
    bottom: the bar's room has to be part of Payload's page ("Room for the
    phone bar", below).
  - At 1024 px and under, `account/account.css` sets the width of the two
    lines around Payload Settings on the account page
    (`.payload-settings::before` and `::after`; same section below).

## AI Assistant (PLAN §18.4, after 2.9.0)

Built as a Sidekick-style **docked panel** rather than the Home widget
(Vincent, Nov 29, 2026, with Shopify screenshots), in two PRs: the kit's
seams, then AI Chat's panel.

- **Kit:**
  - read hints on the built-in MCP read tools;
  - `connectInMemory` (`@acme/mcp`);
  - `buildStaffMcpContext`, shared by `/mcp` and the host service
    `ctx.host.mcp`, which audits each call;
  - the manifest's `admin.assistant`;
  - the header button, the dock (a provider, so it survives navigation)
    and the Home composer slot.
- **AI Chat:**
  - `POST /assistant` (staff only, 20 a minute, AI SDK tool approval for
    writes);
  - `PATCH /thread` (rename);
  - the panel, Conversations, Home composer and approval cards;
  - a scripted mock assistant for E2E.
- **Verified:**
  - against the real AI Gateway: a read answered from `list_collections`;
    a draft post created only after Confirm and linked; four audit rows
    (IDs only); the thread in `/a/chat`;
  - with the mock: `admin-assistant.spec.ts` (dock, persistence across
    pages, expand/collapse, Home → full width, Cancel changes nothing,
    Confirm creates the draft, rename/delete, members get 403);
  - screenshots in light, dark and phone widths.
- **Fixed along the way:**
  - the dock missed the header button's first announcement (React runs a
    child's effect first);
  - `useChat` ids weren't UUIDs (chat's schema needs them);
  - a new message in a thread with a cancelled change was sent as an
    approval continuation, so the server dropped it (the vendored client
    has the same check);
  - React's development remount aborted the Home message.
- **Not built:** Sidekick's Memory setting, voice mode, and attachments
  from the Home composer (the panel's composer has them).

## Bars above the page and the assistant (after 2.11.5)

Reported by Vincent (Dec 1, 2026): the expanded assistant covered the
Updates bar, and on phones the bar didn't show above the assistant at all.

- **Cause:** the bars are in the page's flow above Payload's layout; the
  assistant is `position: fixed` from the top of the screen.
- **Built:**
  - the bars (theme preview, then the critical alert or Updates) are one
    `header` component in one wrapper, `alerts/HeaderBars.tsx`;
  - `alerts/HeaderBarsFit.tsx` writes the part of that wrapper still on
    screen to `--kit-bars-offset` on `<html>`;
  - the assistant starts below it when expanded and as a sheet (1024 px and
    under). Docked, the page narrows and the bars with it, as before.
- **Fixed along the way:**
  - the sidebar's foot (settings, Sign out) fell off the screen under the
    Updates bar. The old fit (`NavViewportFit`) watched `<body>` for the bar
    appearing, but Payload gives `<body>` the screen's height, so a bar that
    loads after the page was missed until the next scroll. The sidebar now
    uses `--kit-bars-offset`;
  - from 769 px up, a short page scrolled by the bar's height: Payload's
    layout is at least a screen tall. A recorded exception to "don't restyle
    Payload classes": `alerts.css` takes the bars off `.template-default`'s
    minimum height.
- **Verified:** 22 admin pages at phone, tablet, laptop and desktop widths
  with the bar showing, at the top, part-scrolled and scrolled, with the
  assistant docked and expanded: nothing fixed or sticky crosses the bar, no
  sideways scroll, the sidebar ends on screen. `admin-assistant.spec.ts`
  covers the expanded panel, the phone sheet and dismissing the bar.
- **Found, fixed next (below):** the Account page scrolled sideways by
  12 px between 769 and 1024 px, and on phones the end of Home sat under the
  bottom bar. Both happened without a bar.

## Room for the phone bar and the Account page's lines (after 2.11.6)

The two layout bugs found while checking the bars above the page. Neither
needs a bar above the page to show.

- **Phones: the end of a long page sat under the bottom bar.**
  - **Cause:** the bar's room was `padding-bottom: 96px` on `<body>`.
    Payload gives `<html>`, `<body>` and `#app` the screen's height, so the
    page overflows `<body>` and that padding added nothing to scroll into.
    At 390 × 844 Home's last card ended 66 px below the bar's top edge, All
    Settings 40 px, Navigation 16 px. Short pages only fitted because
    Payload's layout is one screen tall.
  - **Built:** the room is bottom padding on `.template-default__wrap`
    (`nav/admin-tab-bar.css`): the bar's 52 px, the gap under it (20 px, or
    the phone's safe area) and 24 px of air, 96 px on most phones. A page
    that fits the screen with that room doesn't grow: the wrapper stretches
    to the layout's height, padding included.
  - **Side effect:** the room comes after a page's own bottom spacing
    (Payload leaves 80 px under a list). A list whose rows end in the last
    176 px of the screen now scrolls a little, where it used to fit with its
    end already above the bar: Navigation Items scrolls 38 px at 390 × 844.
  - **With a bar above the page:** `alerts.css` takes the bars off the
    layout's minimum height at every width now. It was 769 px and up,
    because on phones that extra scroll was what brought a page's end out
    from under the bottom bar. A short page no longer scrolls by the bar's
    height on phones either.
- **Tablets: the Account page scrolled sideways by 12 px (769–1024 px).**
  - **Cause:** Payload draws the lines above and below Payload Settings
    from the left gutter and makes them `100% + 5 × --base` wide. From
    1024 px down the fields span the page and the gutter is narrower, so the
    lines ended past the screen's edge: 12 px on tablets, 52 px on phones.
  - **Built:** `account/account.css` makes them `100% + 2 × --gutter-h` wide
    at 1024 px and under: gutter to gutter, like Payload's own tables. Fixed
    where it starts, not by clipping the page on tablets as on phones, so
    the sideways check in `admin-responsive.spec.ts` still sees what a
    screen does at tablet width.
  - **The phone clip stays** (`mobile-header.css`). It isn't only for these
    lines: with ☰ open Payload leaves the page a 0 px column beside the
    menu, and without the clip its content spills 232 px past the screen.
- **Checked, unchanged:** Payload's own pieces at the bottom of the screen
  (the selection bar on a list, the bulk-edit drawer's buttons) are
  `position: fixed`, so the page's room doesn't move them. The assistant
  sheet still runs from under the bars above the page to the bottom of the
  screen, with the bottom bar hidden.
- **Verified:**
  - at 390 × 844, with and without Updates available, 48 pages (every
    sidebar link, Account, Alerts, All Settings, Connections, Updates and a
    new post): every page's end is 24 px or more above the bar, and a page
    that fits the screen with the room doesn't scroll;
  - `/admin/account` has no sideways scroll at 769, 800, 900 and 1024 px (it
    was 12 px);
  - with the phone clip switched off, 90 pages (every sidebar link, plus a
    Create New page and a record for each collection) at 360, 390, 768, 769,
    810, 900 and 1024 px: none scrolls sideways.
- **Tests:** `admin-responsive.spec.ts` adds `/admin/account` and, on
  phones, checks that each screen's end clears the bottom bar (under Updates
  available). `admin-tab-bar.spec.ts` checks Home's last card, and that a
  short list doesn't scroll under Updates available.
- **Found, not part of this:** on phones the bottom bar draws over Payload's
  selection bar (a list with rows ticked) and over Save and Publish in the
  bulk-edit drawer, and takes their taps. Payload pins both to the bottom of
  the screen; this was so before.

## PLAN.md items checked after 2.9.0 (Nov 29, 2026)

A second pass over PLAN.md §1–§29, against this log and the code, found
items the log didn't name. Each is accounted for here.

**Built, not named above.**

| PLAN                                                     | Built as                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §11.2 Users list columns                                 | Display Name · Email · Roles · Account Status · Last Active                                                                                                                                                                                                                                         |
| §9.2 Comments on Community Posts                         | A Comments join tab (and Reports) on each community post                                                                                                                                                                                                                                            |
| §11.12 Manage in Billing on Users › Subscriptions        | Billing's tab on Users has the button (PR 4)                                                                                                                                                                                                                                                        |
| §11.18 / §24 #12 Modules rows link to the module page    | `ModuleNameCell` links each row                                                                                                                                                                                                                                                                     |
| §11.19 Updates rebuilt                                   | `DefaultTemplate` + `Gutter` with Payload cards                                                                                                                                                                                                                                                     |
| §8.6 / §17.4 Billing Settings link; module Settings link | Order 990 in an owned section, order 999 in a module group (`nav-model.ts`)                                                                                                                                                                                                                         |
| §13.4 `core:theme-contrast`                              | Info alert from `themeAlerts` (`attention-server.ts`)                                                                                                                                                                                                                                               |
| §18.2–§18.3 Home widgets and v1 alerts                   | Members, Published This Week, Latest Comments, billing's Active Subscriptions and Monthly Revenue tiles; 3 banners and 6 pills with View All Alerts (N); `core:updates`, `core:reports`, `core:push-failed`, `core:jobs-failed`, `billing:past-due`, `billing:catalog-sync`, `chat:gateway-missing` |
| §17.5 module count pills                                 | `navBadges` (docs/MODULES.md → navBadges)                                                                                                                                                                                                                                                           |
| §20.1 All Settings in the gear menu                      | `nav/SettingsMenu.tsx`                                                                                                                                                                                                                                                                              |
| §11.11 / Q18 Comments Need Approval off by default       | `CommunitySettings.commentsNeedApproval` defaults to false                                                                                                                                                                                                                                          |
| §23.2 Group By per collection                            | On Comments, Community Posts, Events, Lessons, Reports, Push Notifications, Users, Enrollments, Background Jobs and the content types; staff pick the field in Payload's control                                                                                                                    |
| §24 #2 custom views authorize the user                   | All nine views 404 or redirect without the right role                                                                                                                                                                                                                                               |
| §24 #16 one Payload version                              | Every Payload package uses the pnpm catalog version                                                                                                                                                                                                                                                 |

**Not built (recorded).**

| PLAN                | Item                                                                                                    | Why not now                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| §11.2               | Users ⋯ View Public Profile; Revoke on a Private Feeds row; single-record Resend Invite                 | Small actions not picked; Revoke is the Revoked checkbox on the feed; Resend Invites works from the list (PR 5) |
| §11.4, §10.2        | Content ⋯ View on Site and Copy Link                                                                    | Payload's own Live Preview and Duplicate are there; the two extra items weren't picked                          |
| §11.5               | Audio Episode and Videos Playback tabs; Photos bulk upload                                              | Content · SEO tabs instead (PR 7); bulk upload not checked                                                      |
| §11.7, §11.14       | Static map on Locations; preview of a banner or onboarding screen                                       | Need a map service and preview components                                                                       |
| §14.2, §14.5        | Kit-wide `admin.pagination` and `defaultSort`; one money and count format                               | Payload's defaults; money is formatted where it shows (billing)                                                 |
| §21.2               | Connector actions as document-control buttons; a version and update side panel                          | The actions stay on the connector panel (Test Connection, register, resync)                                     |
| §23.3               | History on Modules (`maxPerDoc: 20`)                                                                    | Waits for modules to declare history                                                                            |
| §23.4               | Live preview on Docs                                                                                    | Recorded with Videos                                                                                            |
| §11.9, §24 #15      | Regenerate All Images as a background job                                                               | Runs in the request, behind a confirmation                                                                      |
| §18.3               | `billing:webhooks-failing`                                                                              | The Stripe adapter must record failures first                                                                   |
| §21.3               | Slack and Sendblue connection status                                                                    | Those adapters report no status yet                                                                             |
| §24 #14, #17, §18.6 | `useFormFields` review; dashboard fallback plan                                                         | Not reviewed in this run                                                                                        |
| §5.2, §26           | Reopen the last group on Home; hide family tabs with one member; label objects through `translateLabel` | Small polish not picked                                                                                         |
| §28                 | meet-dream follow-up (placements, `ideas` module, renames, §7.3)                                        | A meet-dream PR, after it takes kit 2.9.0                                                                       |

**Built differently.**

| PLAN                                                       | Build                                                                                                       |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| §13.6 ESLint rule bans Tailwind class strings in the admin | The rule bans `@acme/ui` and `~/components/ui` imports in admin code (phase 5); class strings aren't linted |

## Connections (PLAN §11.23, kit 2.21.9)

`/admin/connections` now lists every connection, not only installed
connectors (docs/CONNECTIONS.md).

- **Catalog:** `lib/admin/connections/catalog.ts` (entries, checks, the 3 s
  limit), `types.ts` (client-safe labels, summary, Home alerts), `run.ts`
  (the real context, the one-minute tagged cache). Module declarations come
  from the generated `modDeclaredConnections` / `modConnectionChecks`.
- **Page:** `ConnectionsView` (server, admins) + `ConnectionsClient`
  (Payload `Banner`, `Button`, `Pill`, `toast`; the kit's `kit-connection`
  cards and plain CSS in `settings.css`). Category filters are plain buttons
  with `aria-pressed`, styled from Payload's variables.
- **Routes:** `POST /api/cms/connections/check` (one card, or drop the
  cache) and `POST /api/cms/connections/test-email` (SMTP, to the admin).
  Both admins only.
- **Links moved here:** Updates' Connect GitHub, the Modules banners,
  `ModuleInfoPanel`, the Updates alert and Home widget, the GitHub setup
  step and alert (`#github`); All Settings' connector cards (`#<id>`);
  `/cms-setup/services` and the Supabase setup alert.
- **Alerts:** one per required connection missing or broken
  (`connection-<id>`), critical on production.

| Asked for                                     | Built as                                                           | Why                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Connect returns to `#<id>`                    | Returns to `/admin/connections?github=connected`, then scrolls     | The connect route accepts a path only; the page maps the callback to its card |
| Sign-in emails: custom SMTP on, or rate limit | Not Checked on a hosted project, with a link to Supabase's page    | Supabase's public settings don't say which sender it uses                     |
| File storage: HEAD on the bucket              | An unsigned HEAD on the endpoint (any answer = reachable)          | No S3 SDK in the app; a signed request would mean adding one                  |
| Vercel Connect                                | Shown only when Dream offers it; otherwise a line of text          | Dream doesn't offer Vercel connections yet                                    |
| Available connectors                          | Catalog entries marked as connectors; empty until the catalog does | The public catalog doesn't mark connectors yet                                |

## Site License details (PLAN §11.22, kit 2.21.10)

The Site License side panel shows what the registry says about the site,
when it says it (docs/MODULES.md → Site license).

- **Stored:** register and the check-in keep the reply's `kind`,
  `licenseSource`, `licenseUntil` and `productionSite.domain` on the
  `dream-site` global (four hidden fields, one Payload migration;
  `registryDetailsFromReply` in `lib/dream/site-core.ts`).
- **Panel:** the sidebar field is now `DreamSiteStatusField` (server: reads
  the global's data and the connections summary) around the same client
  card, `DreamSiteStatus` (Payload `Pill`, the kit's `kit-license` CSS). The
  lines come from a pure view model, `lib/dream/site-panel.ts`.
- **Connections line:** "4 of 6 connected" linking to `/admin/connections`,
  from the last run Home's alerts keep, else one run bounded to 4 seconds.

| Asked for                                     | Built as                                                   | Why                                                                                  |
| --------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A connections summary in the panel            | Shown only alongside registry details                      | With an older registry the panel must look exactly as before                         |
| E2E with a stub registry returning the fields | The spec writes the stored details; parsing is unit tested | A localhost deployment never registers or checks in, so no registry reply reaches it |

## Deviation register

Where the build knowingly differs from the wireframes.

| Wireframe                                                                                    | Build                                                                                                             | Why                                                                                                                                                |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sidebar 260 px, header 56 px, 40 px buttons, pill-shaped document tabs                       | Payload's own sizes and document tabs                                                                             | Payload styling only                                                                                                                               |
| Blue info banners (W21, W25)                                                                 | Payload's default banner unless Payload 3.94 ships an info style                                                  | No info style in Payload's CSS                                                                                                                     |
| Workspaces, Redirects, Exports, Search Index links; header Search button                     | Appear when those features are built                                                                              | Out of this run                                                                                                                                    |
| New slugs in URLs                                                                            | Old slugs with new labels                                                                                         | Slug renames are a later release                                                                                                                   |
| Videos, Audio, Photos, Events, Locations shown as optional                                   | Still core in this run                                                                                            | Extraction is a later release                                                                                                                      |
| Dark pills, cards and modals not drawn                                                       | Generated from the theme's dark tokens                                                                            | Only W1 was drawn in dark                                                                                                                          |
| Module tabs differ between W21 and W22                                                       | One style (family tabs) on both                                                                                   | Consistency                                                                                                                                        |
| Counts in tab labels ("Lessons (12)", "Enrollments (3)")                                     | Plain tab labels; the count shows in the table heading in the tab                                                 | Payload tab labels are static                                                                                                                      |
| Count pills unchanged for editors and on a fresh install (W05, W07)                          | Pills show real counts for what that user can see                                                                 | The drawings reuse sample data                                                                                                                     |
| Subscriptions before Enrollments in the Users tabs (W12)                                     | Module tabs come after the page's own tabs                                                                        | One rule for every module tab                                                                                                                      |
| Lessons drag to reorder (W15)                                                                | Sorted by each lesson's Order number                                                                              | A join's `orderable` adds a column: a data change, not this run                                                                                    |
| Workspaces tab, Activity tab, Resend Invite on Users (W12)                                   | Appear when those features are built                                                                              | Out of this run                                                                                                                                    |
| Series side panel: Status, Publish Date, Author (W15)                                        | Payload's own status bar; no Author field exists                                                                  | No new fields in this run                                                                                                                          |
| Number tiles two per row on phones (M2)                                                      | One per row                                                                                                       | Payload's dashboard stacks every widget below its small breakpoint                                                                                 |
| Time on each alert ("2 hours ago", W10)                                                      | No time                                                                                                           | An alert is a current state, not an event with a start time                                                                                        |
| "Dismissed" filter on Alerts (W10)                                                           | "Snoozed"                                                                                                         | Alerts can only be snoozed; a fixed problem leaves by itself                                                                                       |
| Search button in the header (W6)                                                             | Appears with the Search feature                                                                                   | Out of this run                                                                                                                                    |
| Install Module as a confirmation after the drawer (W20)                                      | The drawer's Install starts it, as today                                                                          | The existing flow already shows each install's stage                                                                                               |
| Update column on Modules (W20)                                                               | The update shows next to the version                                                                              | One fewer column; the button is where the number is                                                                                                |
| Roles & Permissions, Exports, Search Index cards (W23)                                       | Appear when those modules exist                                                                                   | Out of this run                                                                                                                                    |
| GitHub Connector card on Connections (W24)                                                   | GitHub is under System → Updates                                                                                  | It is the kit's own connection, not an installed connector                                                                                         |
| Field tabs General · Pricing Page · … on module settings (W22)                               | The module's own settings tabs                                                                                    | Each module defines its tabs                                                                                                                       |
| Pin from a popup on the group's label (PLAN §8.9)                                            | Pin from the module's page                                                                                        | One clear place; the sidebar stays free of extra controls                                                                                          |
| Presets on Subscriptions (W27)                                                               | Numbers above the list that filter it, and Group By                                                               | A module's list joins saved views with its own migration                                                                                           |
| "Presets" menu with the views listed inline (W11)                                            | Payload's Select Preset control, which opens a list                                                               | Payload's own control                                                                                                                              |
| All Enrollments / All Private Feeds views (W11)                                              | Not seeded                                                                                                        | Those lists open unfiltered already                                                                                                                |
| Checkboxes and links in the draft accent (W25)                                               | Payload's style                                                                                                   | Only buttons and the nav marker take the brand color (PLAN §13.2)                                                                                  |
| Report tabs Details · Target · History (W17)                                                 | One page with a Reported Content card in the side panel                                                           | The target fits one card; Resolved By / At record who acted                                                                                        |
| Approve / Hide in the selection bar (W17)                                                    | Approve Selected / Hide Selected in the list's ⋯ menu                                                             | Payload's selection bar takes no custom buttons                                                                                                    |
| Device preview for iOS and Android (W19)                                                     | One lock-screen preview                                                                                           | Both show title and body the same way at this size                                                                                                 |
| Background Jobs Status column (W33)                                                          | Has Error and Total Tried                                                                                         | Payload's jobs have no status field                                                                                                                |
| Restore confirmation that names the effect (PLAN §23.3)                                      | The page's description says it                                                                                    | Payload's restore dialog has fixed text                                                                                                            |
| View as User opens the app as the member, with a banner and Exit (PLAN §11.27)               | A read-only page in /admin of what the member sees                                                                | The app uses the browser's own Supabase session (see Phase 12)                                                                                     |
| Required Reason before View as User (PLAN §11.27)                                            | No reason asked; each view is audited                                                                             | Read-only, and shows only what admins can already open                                                                                             |
| Editors trash, only admins delete permanently (PLAN §24 #11)                                 | Not built: delete access is unchanged                                                                             | Payload computes the Delete permission without the operation, so the screen can't offer Trash while refusing a permanent delete                    |
| Authors edit their own content (PLAN §25)                                                    | Posts only                                                                                                        | Posts is the one content type with an author field; others need one first                                                                          |
| Plan tabs Details · Pricing · Stripe · Subscriptions (W18)                                   | Details · Pricing · Subscriptions · Stripe                                                                        | A module's tab comes after the page's own tabs (one rule)                                                                                          |
| Subscriptions Next Attempt column (W27)                                                      | Not shown                                                                                                         | No retry date is stored; Amount shows the last payment                                                                                             |
| Users ⋯ Sign Out Everywhere (PLAN §11.2)                                                     | Not built                                                                                                         | Supabase's admin sign-out takes the user's own token, not their id                                                                                 |
| Backfill Users as a background job (PLAN §11.2)                                              | Runs in the request, with a confirmation and a toast                                                              | Fast at a starter's scale; the CLI stays for large sites                                                                                           |
| Title suffix and icons from Theme Settings branding (PLAN §13.3)                             | "– Dream Admin" from `APP_NAME`; the static favicon files                                                         | Payload's admin meta is fixed at build time                                                                                                        |
| Change Password and an app profile link on the Account page (PLAN §11.26)                    | Gear menu → Your App Profile; admins' Change Password on Users                                                    | Payload's Account view doesn't render the Users page's controls                                                                                    |
| Posts saved views Scheduled and Mine; Scheduled status pill (W1, §11.4)                      | Not seeded; Group By on Posts                                                                                     | A Scheduled view needs a stored publish job per post, and Mine needs the viewer in a saved filter, which Payload's presets can't hold              |
| Series Items column (W15)                                                                    | The Lessons and Episodes tabs list them                                                                           | A count column needs a stored or virtual field                                                                                                     |
| Categories Used In column; Group By on Categories (W1)                                       | Not shown                                                                                                         | Categories is a nested tree; a count across eight collections needs a field                                                                        |
| Media Regenerate All Images as a list ⋯ action (PLAN §11.9)                                  | Stays on AI Settings, now with a confirmation                                                                     | Payload's upload list has no ⋯ slot for it, and it belongs with the image settings                                                                 |
| Forms ⋯ Copy Embed Code (§11.15)                                                             | Not built                                                                                                         | The kit has no public embed route for a form yet                                                                                                   |
| Authentication tabs Directory Sync, 2FA, Single Sign-On (PLAN §11.21)                        | Account Model · Methods · Sign-Up · Security · Copy · SSO Routing                                                 | Those features don't exist yet; each brings its own tab                                                                                            |
| AI Settings tab Writing Assistant (PLAN §11.21)                                              | Image Generation · Image Review                                                                                   | No writing assistant yet                                                                                                                           |
| Modules Group By Type (W20)                                                                  | Group By Enabled or System                                                                                        | Type and Source are computed columns, which Payload can't group                                                                                    |
| Uninstall's confirm button disabled until the slug is typed (PLAN §11.18)                    | A wrong slug cancels with a toast; nothing changes                                                                | Payload's confirmation modal has no disabled state                                                                                                 |
| Update All merges every pending update (PLAN §11.19)                                         | Merges the ones that don't need a review                                                                          | Removals, major versions and conflicts always wait for a person                                                                                    |
| Theme Last Published names who published (W25)                                               | Date only                                                                                                         | Theme Settings has no Last Changed By field; adding one is a schema change                                                                         |
| Seeded views on Categories, Tags, Space Groups and Forms (§23.1)                             | Saved views on, none seeded                                                                                       | Nothing on those lists is worth a shared filter; staff save their own                                                                              |
| Scheduled view on every content type (§23.1)                                                 | Not seeded                                                                                                        | A saved filter can't hold "after now"; see the Posts row above                                                                                     |
| `core:seed` opens the setup screen                                                           | Opens Home, which sends an unseeded site to setup                                                                 | An alert links inside /admin                                                                                                                       |
| Virtual titles for Enrollments, Private Feeds, Reviews, Reports, Subscriptions (PLAN §24 #6) | Enrollments: the course; Subscriptions: the plan; Form Submissions: the form; Reviews: their Title; Reports: none | Payload allows a virtual title only when it is linked to one relationship field; nothing a report links to names it                                |
| Title Case on every label (PLAN §14.6)                                                       | Checkbox labels stay sentences ("Offer Apple Pay / Google Pay buttons")                                           | A checkbox label reads as a statement next to the box, as in Payload's own fields                                                                  |
| Index every searchable field (PLAN §24 #5)                                                   | Short fields only (titles, names, email); long text isn't indexed                                                 | A b-tree index on long text gains little for `contains` search and can outgrow its size limit                                                      |
| Status pill beside the document title (W12, W17, W19)                                        | A pill in the document controls (Users, Reports, Push Notifications)                                              | Payload has no slot by the title; the controls bar is where it shows a draft's status                                                              |
| Saved By column on Versions (W30)                                                            | Not built: each version's page shows Last Changed By                                                              | Payload's Versions list has fixed columns; adding one means replacing the whole view                                                               |
| AI Chat overview tiles Messages, Skills, Channels (W21)                                      | Messages This Week, Skills (enabled), Channel Contacts (people on Slack or SMS), on AI Chat's page                | Channels are adapter modules, not data; the contacts count shows the channels in use. The tiles stay off the default Home (manifest `home: false`) |
