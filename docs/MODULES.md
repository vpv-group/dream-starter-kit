# Modules

## Naming

A module is something you add to your app, such as Billing or Notifications.
In code it is a folder in `modules/`; the code says `module` in full
(`defineModule`, `module.config.ts`, `/api/modules`) and `mod` where a short
prefix is needed (`@acme/mod-<slug>`, `pnpm mod`, `mod_<slug>_*` tables,
`/api/mod/<slug>`, `MOD_*` env vars). A feature is one thing a module does,
such as a pricing screen or a coupon. A connector is a module's link to
another company's service, such as Slack or Stripe.

In this kit, `chat-adapter-slack` is the Slack connector and
`chat-adapter-sendblue` is the Sendblue connector: both let the AI Chat module
answer outside the app. `billing-adapter-stripe` is the Stripe connector: the
Billing module's web payment provider. Connectors are built as
[adapters](#how-the-host-consumes-modules) of the module they extend. A
connector used by several modules (kit ≥ 2.21) is one module with
`kind: "connector"` that serves each of them (`adapters`).

Modules used to be called "extensions" (`ext` for short). Projects created
before the rename upgrade automatically, apart from a few settings outside the
repo; see [Upgrading from extensions](#upgrading-from-extensions).

## Overview

The kit is a host for **installable modules**: vendored pnpm workspace
packages under `modules/<slug>/` that own their tables, screens, API routes,
CMS collections and settings — installable with one command (or one click in
`/admin`), updatable from upstream even after local edits, and removable
without touching unrelated code. Design rationale lives in
`docs/MODULES-PLAN.md`; this is the working reference.

**The governing constraint:** Next.js and Expo are statically bundled and
serverless has a read-only filesystem. There is no runtime plugin loading —
_installing a module means code lands in the git repo, CI gates it, the
deploy rolls, and the boot-time bootstrap applies migrations._ The framework
makes that pipeline feel like one click.

## The model in one paragraph

A module is a workspace package with a typed manifest
(`module.config.ts`, `defineModule()` from `@acme/mod-kit`) and a strict
exports split that keeps server/Payload code out of the native bundle. The
host consumes modules **only** through committed generated files produced by
`pnpm mod sync` (registries, route stubs, materialized migrations) — static
imports, no runtime discovery. Forgetting sync fails `pnpm test` via the
registry drift test. Provenance lives in `modules.lock` + hidden
`refs/mod-base/<slug>` snapshot refs, which make updates a real git three-way
merge over your local modifications.

## Anatomy (the working reference is `modules/reminders`)

```
modules/<slug>/
  module.config.ts      defineModule({...}) — the manifest
  package.json             @acme/mod-<slug>; exports map below
  src/
    index.ts               CLIENT-SAFE barrel: validators + hooks (web+native)
    hooks/  validators/    zod/v4 + react-query over useSupabase()
    web/                   client components (@acme/ui); may import next/*
    web-server/            optional: RSC pages using the Payload Local API
    native/                react-native-reusables screens (@acme/ui-native)
    server/                import "server-only"; exports routes/publicRoutes
    payload/               collections, globals, plugins, migrations, seed, settings
  supabase/
    migrations/001_*.sql   LOCAL sequence numbers — never timestamps
    drop.sql               teardown for `mod remove`
    functions/<slug>-*/    optional Deno edge functions
  tests/                   vitest unit tests (run by root `pnpm test`)
```

### Bundle safety (the hard rules)

| Entry          | May import                                                       | Guarded by                                                                               |
| -------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `.` (barrel)   | zod, react-query, `@acme/api`, `@acme/config`, `@acme/cms` types | RN-safe by construction; expo lint bans the rest                                         |
| `./web`        | `@acme/ui`, next/* — **client-safe only**                        | the client registry imports it for widgets — server imports here leak into client chunks |
| `./web-server` | payload Local API, node — RSC pages (`rsc: true` routes)         | never imported client-side                                                               |
| `./native`     | `@acme/ui-native`, expo-*                                        | the only module code Metro ever sees (plus `.`)                                          |
| `./server`     | anything server-side; first line `import "server-only"`          | poison pill + dispatcher-only imports                                                    |
| `./payload`    | `payload`, `@acme/mod-kit/payload`                               | unreachable from clients                                                                 |
| `./admin`      | `@acme/ui`, the module's barrel — **client component**           | imported only by Payload's admin import map (module page)                                |

The CI `expo export` smoke check is the backstop: a server import leaking into
the native graph fails the PR.

**Native packages travel with the module.** A module lists the `expo-*` /
`react-native-*` packages it needs in its own package.json `dependencies`
(at the app's Expo SDK version); Expo's autolinking follows dependencies, so
they're compiled into the app. Permissions and other native config come from
the module's own config plugin (`app.plugin.js`, manifest
`native: { plugin: true }`). Installing, updating or removing such a module
needs a **new native build** — sync says so. Full guide:
[NATIVE.md](./NATIVE.md).

**One version of each shared package.** The app can only have one copy of a
package (two copies of a native one break the iOS and Android builds, and the
`postinstall` check refuses mismatched versions). So wherever a module depends
on a package the app itself declares, `mod add`, `mod update` and `mod sync`
rewrite the module's spec to the app's, `catalog:` included
(`tooling/mod/src/align-deps.ts`). Add and update do it before the pristine
snapshot, so it never shows as a local edit or a merge conflict. After a kit
update that bumps a shared package, run `pnpm mod:align` before
`pnpm install` (the kit-update job does); it needs no installed
dependencies. A package only modules use keeps the module's own version,
unless two modules disagree on it: then, within one major version (one minor
for `0.x`), every module moves to the highest spec, which each of them
accepts. A split across major versions is left for a person; the `postinstall`
check names it.

## Namespacing (collisions hard-fail `mod sync`)

| Thing           | Rule                                                                            | Example                     |
| --------------- | ------------------------------------------------------------------------------- | --------------------------- |
| slug / package  | `^[a-z][a-z0-9-]{1,30}$` / `@acme/mod-<slug>`                                   | `chat`                      |
| Supabase tables | `mod_<slug_snake>` or `mod_<slug_snake>_*`, RLS required                        | `mod_chat_threads`          |
| Payload slugs   | `mod-<slug>-*` (labels stay clean)                                              | `mod-billing-plans`         |
| Web routes      | `/a/<slug>/…` default (or per `routes.base`); validated `mount` overrides       | billing mounts `/billing`   |
| Server API      | `/api/mod/<slug>/…`                                                             | `POST /api/mod/chat/stream` |
| Edge functions  | `<slug>-*` (prefer a cron route + `kit_register_app_schedule`)                  | `chat-adapter-sendblue-*`   |
| Env vars        | `MOD_<SLUG>_*` (client keys get `NEXT_PUBLIC_`/`EXPO_PUBLIC_` added by codegen) | `MOD_CHAT_MAX_TOKENS`       |

A best-effort SQL lint verifies migrations only DDL tables the manifest
declares and never touch `auth.*`/`storage.*`/role/grant DDL. DML is only
counted where it really is DML (`update <table> set`, `insert into`,
`delete from`), so `for update` policies, `before update` triggers and
`on update cascade` are fine.

**Trigger hook-points.** A module that must react to core data (a CRM
mirroring sign-ups, say) declares `database.triggersOn`: the core
hook-point tables `organizations`, `memberships`, `invitations`,
`profiles`, `auth_events`, or tables of modules it `requires`. Triggers on
those tables must be named `mod_<slug>_*` and dropped in `drop.sql`; the
lint rejects triggers on any other foreign table. Trigger functions should
be `security definer`, catch their own errors and never block the core
write.

**Service-only functions.** Module SQL can't GRANT or REVOKE, so a
function meant for the server (service role, cron) checks its caller itself:
`if coalesce((select auth.role()), '') in ('authenticated', 'anon') then
raise exception … using errcode = '42501'`. See
`mod_notifications_broadcast` and `mod_reminders_claim`.

**Retention and housekeeping.** Nothing grows forever. A module whose
tables accumulate rows (logs, history, outboxes, dedupe keys) ships a purge
function and registers it from a migration; the kit's hourly Supabase Cron
job (`private.run_housekeeping()`) runs it, isolates failures, and writes
the per-task counts to the audit log. Windows come from the retention
policy table, never from literals, so a compliance module can raise them
and a legal hold can pause them:

```sql
-- in the module's migration
select public.kit_register_retention('mod_crm_activity', 365, 'CRM activity timeline');
create or replace function public.mod_crm_purge() returns integer
language plpgsql security definer set search_path = '' as $$
declare _cutoff timestamptz := private.retention_cutoff('mod_crm_activity'); _n integer;
begin
  if _cutoff is null then return 0; end if;       -- unknown class or legal hold
  delete from public.mod_crm_activity a where a.id in (
    select x.id from public.mod_crm_activity x where x.occurred_at < _cutoff limit 10000);
  get diagnostics _n = row_count; return _n;
end $$;
select public.kit_register_housekeeping('public.mod_crm_purge', 'crm');

-- in drop.sql
select public.kit_unregister_housekeeping('crm');
```

Batch deletes (≤10k rows per call; the next hourly run drains a backlog), and
index the column you delete by (BRIN suits append-only timestamps).
Audit-class data (who did what) is kept on the long `audit` policy, not
short-purged. Server code can append to the kit's audit log with the
service-role RPC `audit_log_event(action, actor_id, …)` — IDs and labels
only, never content or PII.

**Database guardrails.** These run in CI's integration job (all inside
`pnpm test:rls`) and are worth running before you commit a migration:

- `pnpm db:advisors` — Supabase's Security + Performance Advisor lints
  (`supabase db advisors --local`): unindexed foreign keys, `auth.uid()` not
  wrapped in a select, overlapping permissive policies, duplicate indexes,
  RLS gaps. Fails on any warning. In CI, `pnpm test:rls` runs it strictly in
  the kit's repository and as an advisory report in apps, so a module's
  warning never blocks an app's kit updates.
- `tooling/rls-tests/src/definer-guards.test.ts` — every SECURITY DEFINER
  function in `public` that anon can execute must check its caller
  (`auth.uid()` / `auth.role()`). Module SQL can't `REVOKE`, so put the guard
  in the function; a function you register for housekeeping
  (`kit_register_housekeeping`) also loses API execute automatically. It
  fails only for the kit's own functions (core and preinstalled modules); an
  installed module's unguarded functions are printed as a warning for the
  module's author, so they never fail an app's kit update. Module authors:
  run the same check in your module's CI.
- `tooling/rls-tests/src/plans.test.ts` (part of `pnpm test:rls`) — EXPLAINs
  the hot queries as a signed-in user: a public security-definer function
  called per row in a policy (`is_org_member(org_id)`) or a per-row SubPlan
  fails it, and so does a hot query that stops using its index. Add your
  module's hot queries to it, or mirror it in `tests/rls/`.

**Module tests.** Unit tests live in `modules/<slug>/tests/*.test.ts` and run
in `pnpm test` (no database). Suites that need the live database go in
`modules/<slug>/tests/rls/*.test.ts` — `pnpm test:rls` picks them up alongside
the kit's and they import `admin`, `createUser`, `signIn`, `anonymousUser`
from `@acme/rls-tests/helpers` (exclude `tests/rls/**` from the module's own
vitest config). Browser specs go in `modules/<slug>/e2e/*.spec.ts` and run in
the `modules` Playwright project (`pnpm test:e2e`) with the founder setup and
helpers from `@acme/web-e2e/helpers`. A module in its own repo gets its
`tests/rls` run in CI too (`pnpm mod ci --rls`, see Module CI).

**Environment variables.** `turbo.json` declares `MOD_*`,
`NEXT_PUBLIC_MOD_*` and `EXPO_PUBLIC_MOD_*` globally, so module code may read
its own `process.env.MOD_<SLUG>_*` keys without tripping
`turbo/no-undeclared-env-vars`.

## How the host consumes modules

`pnpm mod sync` (drift-tested, so commit its outputs):

- **registries** in `apps/nextjs/src/mod/*.generated.ts` +
  `apps/expo/src/mod/*.generated.ts`: nav defaults, widgets, icon map, server
  route tables, Payload collections/globals/plugins/migrations/seeds/settings,
  merged env shapes, the bundled lock, and the Expo app's module config
  plugins + native fingerprint (`plugins.generated.json`,
  `native.generated.json`);
- **route stubs**: two-line `page.tsx`/screen files under `/a/<slug>` (or the
  mount override), plus a per-module `layout.tsx` that 404s when disabled;
  with `routes.base` (below) they go under `/a/<base>`, and `/a/<slug>/…`
  becomes a redirect to it;
- **migrations**: module SQL is version-pinned (`modules/.mod-lock.json`)
  and copied into `supabase/migrations/`; Payload migrations are copied into
  the host migrationDir (local CLI) _and_ merged into `prodMigrations` (prod);
- **app deps**: `@acme/mod-<slug>` entries in both apps' package.json;
- the `.env.example` fenced block.

**Server API**: one dispatcher (`/api/mod/[mod]/[[...route]]`) authenticates
every call (session cookie on web, `Authorization: Bearer` on native), applies
the shared rate limit and the enablement gate, then matches `"METHOD /path"` in
the module's `routes` table — golden rule #6 holds for every module
endpoint with zero per-module auth code. **Anonymous Supabase sessions**
(`is_anonymous`, the visitor identity behind favorites and guest checkout)
get **401** on `routes`: a flow that must serve them goes in `publicRoutes`
(manifest `server.publicRoutes`), which skips the session requirement
(`ctx.user` is the anonymous user or null) but stays rate-limited per user
or IP. Callers that prove themselves — signature-verified webhooks (Stripe,
Slack) and cron routes (`isCronRequest`) — are public routes too. A public
route can take its own credentials in `Authorization` (`Basic <id:secret>` on
a token endpoint, a bearer token the module signed): the dispatcher only asks
Supabase Auth about a header that looks like a session (a `Bearer` JWT naming
a user and a role, `lib/mod/route-auth-core.ts`). Any other header is left to
the handler and never leaves the app; `ctx.user` is null and `ctx.supabase`
is a client with no session.

Route keys are exact (`"GET /ping"`, index `"GET /"`) or **wildcards**: a key
ending in `/*` (`"GET /files/*"`) matches every deeper path under that prefix,
never the bare prefix, with the rest of the path in `ctx.params["*"]`. An
exact key wins, then the longest matching prefix (`matchModRoute` in
`@acme/mod-kit/server`). A path that matches under another method gets 405.

**Rate limits.** Every module call spends one shared budget per user (per IP
for anonymous public calls), 60 a minute, in memory per server instance. A
route can set its own with `withRateLimit(handler, …)` from
`@acme/mod-kit/server`, which gives it a separate budget:
`{ limit, windowMs?, key? }`, where `key` is `"user"` (default), `"ip"` or a
function of the request (say, a hash of an API key the handler checks).
`withRateLimit(handler, false)` turns the dispatcher's limit off; use it only
for callers the handler verifies before doing any work, like a signed webhook
(the Stripe adapter's `POST /webhook` does).

**Other URLs than the slug (`routes.base`, kit ≥ 2.12).** A module whose
slug is long or internal can mount its pages elsewhere under `/a`, on web
and native. Only the URL changes: tables, settings, `/api/mod/<slug>` and
the module's identity keep the slug.

- `base: "portal"` mounts every page under `/a/portal/…`.
- `base: ""` mounts each page at `/a/<path>`, so one module can have several
  top-level pages: the client portal has `/a/tickets`, `/a/quotes`,
  `/a/inbox` and `/a/portal`. Every route then needs a path that starts with
  a plain segment, and each first segment gets its own enable/access gate.

Sync writes a redirect from the old `/a/<slug>/…` (path and query kept), so
links already sent in emails and notifications keep working. It goes to the
same path under the base, unless `routes.moved` maps it elsewhere:
`moved: { "": "portal", staff: "inbox" }` sends `/a/client-portal` to
`/a/portal` and `/a/client-portal/staff/7` to `/a/inbox/7` (a key matches
that path and those below it; the longest key wins). Every segment a module
occupies under `/a`, its old slug included, may not be another module's
(`app path` collision). Write the new paths in the module's nav `href`s and
links. Nav rows are keyed by `href`, so on the next boot a changed one
replaces its row with the manifest's defaults (label, order, audience).
Older kits ignore `base` and mount at `/a/<slug>`, so a module that sets it
needs `kitCompat: ">=2.12.0"`.

**Embeddable pages.** A web route with `area: "embed"` mounts at
`/embed/<slug>/…` in the bare `(frontend)/(embed)` group: no site header or
footer and no app shell, so it fits an iframe on another site. Inside the
frame, third-party cookies are blocked, so the layout provides its own
Supabase client with a localStorage session (sign in inside the frame with an
email code; module hooks already send it as a bearer token). For the same
reason the generated layout doesn't run the module's `access.check` (it only
404s a disabled module, as for public pages): the server can't see the
frame's session, so the page shows what an anonymous visitor may see and the
module's API routes enforce access for the bearer token. `proxy.ts`
answers these paths with `Content-Security-Policy: frame-ancestors 'self'
<origins>`, where the origins are the module's rows in
`public.kit_embed_origins`. With no rows, only the app itself can frame the
page. A module sets its list from its own /admin settings with
`kit_set_embed_origins(slug, origins[])` (service role only; plain `https://`
origins, or `http://localhost` for development). The proxy caches the list
for a minute. Serve any loader script (e.g. `embed.js`) from a public route.

**Pages that must never be framed.** The opposite case: a page where one
click grants something (an approval or consent screen, accepting an invite,
confirming a payment) must not load inside any frame, or a hostile site can
lay it under its own page and trick a person into clicking
(clickjacking). Mark the web route `noFrame: true`:

```ts
routes: {
  web: [
    { path: "invite/[token]", component: "AcceptInvite", noFrame: true },
  ],
},
```

`pnpm mod sync` lists those pages' URLs in `modNoFramePaths`
(`registry.data.generated.ts`), and `proxy.ts` answers them with
`Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options:
DENY`, as it does for the kit's own MCP approval screen
(`lib/embed/no-frame.ts`). It works for `app` and `public` pages, wherever
they mount; an `area: "embed"` page can't set it. Web only. Kits up to
2.21.23 ignore the flag (the page can be framed there), so a module that
relies on it needs a newer `kitCompat`.

**MCP tools.** With `server.mcp: true`, `./server` also exports
`mcp: ModMcpExtension` (tools built with `defineMcpTool`, optional Payload
collections and an instructions sentence). The remote MCP server at `/mcp`
adds them while the module is enabled; tool names must start with
`<slug>_`. Since kit 2.14 a tool can act as the caller (`ctx.asCaller()`,
so RLS applies exactly as in the module's UI; mark it `asCaller: true`), and
the module can export `authorize(ctx)` to return a grant (role, scope) that
tools read as `ctx.grant` and use in `visible(grant)` to hide what the caller
can't do. Every tool declares `readOnly` (and every write `destructive`;
`idempotent` is optional): a tool that isn't `readOnly: true` is a write,
which a read-only (`mcp:read`) connection can't call, and
`apps/nextjs/src/mod/mcp-annotations.test.ts` fails a preinstalled module's
tool that leaves them out (other modules' unannotated tools only get a
warning there, and need `mcp:write`). Every remote call is audited and writes are rate-limited. `ctx.admin` (service role) is
for system work only. Helpers for paging, errors and lookups are in
`@acme/mod-kit/mcp`. See docs/MCP.md → Module tools and collections.
Partner users (kit 2.16) only get a module's tools when its extension sets
`partners: true` and `authorize` limits the grant to their records.

**Roles & Permissions** (kit 2.16, docs/ROLES.md). A module registers its
permission keys in a migration with `kit_register_permissions('<slug>', …)`
(defaults per built-in role, `partner_ok` for keys partners may hold) and
removes them in `drop.sql` with `kit_unregister_permissions('<slug>')`; they
appear in /admin → Settings → Roles & Permissions. Check them with
`has_permission(key, level)` in SQL, `can` / `viewerCan` from
`@acme/mod-kit/permissions` in TypeScript, `hasPermission(key)` from
`@acme/mod-kit/payload` in Payload access, and read the person with the host
service `getViewer()`. Nav entries can target `partners` or
`staff_partners`. Modules that let Partner users in scope rows with the
CRM's `mod_crm_partner_*` functions (docs/ROLES.md → For module authors).

**Host services (`ctx.host`)** are on both route contexts:

- `ctx.host.github` reaches the repository connected through the Meet Dream
  AI GitHub App (/admin → Updates) with its short-lived site token, which
  the module never sees. `status()` returns `{ connected, repo }` or a
  reason. `api(path, init)` calls `/repos/<repo><path>`, limited to `""`
  (GET), `/issues…` and `/labels…`; anything else is a 403 and never
  reaches GitHub. `searchIssues(query)` runs a GitHub issue search scoped to
  that repo. With GitHub unconnected, calls answer 503
  `github_not_connected`, so modules must keep working without it.
- `ctx.host.mcp` (kit ≥ 2.10, authenticated routes only; check for it):
  the kit's MCP tools in-process, as the route's user. `connect({
auditAction })` returns a session (`tools` with their JSON Schemas and a
  `readOnly` flag, `call(name, args)`, `close()`), or `null` when the user
  isn't staff or `MCP_ENABLED=off`. It's the same server `/mcp` serves,
  with every enabled module's tools, and Payload access applies exactly as
  in /admin. It needs no signing secret. Each call writes one audit row
  named `auditAction` (IDs only). AI Chat's admin assistant uses it.
- `ctx.host.workspaces` (kit ≥ 2.11, authenticated routes only; check for
  it): the kit's workspace functions as the route's user, so the module gets
  exactly that user's rights (docs/WORKSPACES.md → Staff-managed
  workspaces). `create({ name, slug? })` makes a workspace with no owner
  (staff only); `invite({ orgId, emails, role })` creates invites and emails
  them (owners/admins invite members and admins, staff any role, including
  `owner`) and returns one `{ email, result, link? }` per address;
  `setRole({ orgId, userId, role })` changes a member's role. Errors throw
  with the kit's code as `message` (`not_allowed`, `slug_unavailable`,
  `owners_only`, `last_owner`…).
- `ctx.host.email` (newer kits, routes and public routes; check for it):
  transactional email with the module's own templates, through the app's
  SMTP sender (`SMTP_*`, the same one as the app's own notices; locally
  Mailpit), from the app's sender address. `send({ to, subject, text,
html? })` takes one address and a one-line subject, and resolves to
  `{ sent: true }` or `{ sent: false, reason }`: `not_configured` (no
  `SMTP_HOST`, nothing sent), `invalid`, `rate_limited` (50 emails per
  module every 10 minutes, per server instance) or `failed` (the server
  refused it). Each send is logged as `[mod-email] <module>: …` with the
  result and a masked address, never the body
  (`lib/mod/host-email-core.ts`). Supabase Auth's emails (sign-in codes,
  invites) stay Supabase's; use this for the module's own messages. A
  public route that sends email must verify its caller first (a signature,
  `isCronRequest`), or anyone could make the site send mail.

  ```ts
  "POST /share": async (req, ctx) => {
    const result = await ctx.host.email?.send({
      to: share.recipientEmail,
      subject: "A report was shared with you",
      text: "Open the app to see it.",
    });
    if (!result?.sent) return Response.json({ emailed: false });
    return Response.json({ emailed: true });
  },
  ```

**Extending another module.** A module can be built to be extended by
adapter modules, the way `chat` takes channel adapters (or the paid
`dream:feedback` module takes issue trackers): the core exports a typed
contract plus a route factory from a server-only entry (e.g.
`@acme/mod-feedback/integrations`), adapters declare `requires: ["<core>"]`,
mount the factory's routes, register themselves in the core's table from a
migration (e.g. `mod_feedback_register_provider(...)`), and contribute a
settings tab with `defineAdapterSettings({ target })`.

**Anonymous-user data.** A module that lets anonymous users own rows
registers two SQL functions from a migration:
`select public.kit_register_anon_data('<slug>', 'public.mod_<slug>_merge_anon', 'public.mod_<slug>_anon_has_data');`.
`merge_anon(_from uuid, _to uuid)` moves the rows when the visitor signs in
to an existing account (`lib/auth/merge-anon.ts`, before the anonymous user
is deleted). `anon_has_data(_user uuid) → boolean` keeps the hourly cleanup
of idle anonymous users from deleting someone whose rows still count.
Undo it in `drop.sql` with `kit_unregister_anon_data('<slug>')`. The
`pg_trgm` and `vector` extensions are enabled in `extensions` for module
search and similarity; embedding models come from `DEFAULT_EMBEDDING_MODEL`.

**Menus are CMS-driven** (`kit-modules` + `nav-items` collections,
**Modules** admin group): manifest nav entries are _defaults_, seeded by the
boot reconcile (`lib/mod/reconcile-nav.ts`); staff rename/drag-reorder/re-icon/
toggle in `/admin` and the web sidebar follows without a redeploy. A web
entry can list `children` (kit ≥ 2.5): they become a collapsible submenu
under it, each child its own nav item staff can rename, reorder, move or
turn off. The parent row then only toggles the submenu, so keep the module's
home reachable from its own tabs. Native nav stays flat. The
native app has its own order on the same rows — **Navigation → iOS and
Android App** sets the tab bar (3 or 4 tabs, plus a Search / More list of every item) and
can hide rows on native (deep link only); the app loads it at launch and
caches it offline (docs/CMS.md → `nav-items`). Native nav `href`s must be
screens the module ships: a module's static native routes are rendered
inside the tab slots from the generated `modNativeScreens` map, and its
`mount: "index"` screen is served at `/home`. Disabling a module in
`kit-modules` hides its menu items,
404s its pages and API, and removes its dashboard widgets — without
uninstalling.

**Settings live on the module's page** (**Modules** in `/admin` →
the module, i.e. `/admin/collections/kit-modules/<id>`; link to it with
`/admin/module-settings/<slug>`, which resolves the id). A module puts
settings there in either or both of two ways:

- **Payload fields:** export `settings = defineModuleSettings({ slug, name,
fields })` from `./payload` and set `cms.hasSettings: true`. The fields
  render as a "Settings" group on the module's page, stored on its
  `kit-modules` row (group `mod_<slug>`). They are staff-readable
  (`publicRead` for client-consumed toggles) and admin-editable. Server code
  reads them with `getModuleSettings(payload, settings)` (defaults apply
  before the page is ever saved) and writes them with
  `updateModuleSettings(payload, settings, data, { req })`. `afterChange`
  hooks set on `settings.global.hooks` run when the module's page is saved,
  with the module's settings as `doc`. Secrets stay in the zod env schema.
  - **History on a module collection** (kit ≥ 2.9): set
    `versions: { maxPerDoc: 20 }` and `access.readVersions`, and add
    `lastModifiedByField()` to its fields and `setLastModifiedBy` to its
    `beforeChange` hooks (both from `@acme/mod-kit/payload`), so each version
    shows who saved it. Generate the version tables with
    `pnpm mod payload-migrate <slug> <desc>`. Billing's Plans and Coupons are
    the reference.
  - **Array row labels:** modules can't add Payload import-map entries, so
    the kit pins one generic row label. Set
    `admin: { components: { RowLabel: ROW_LABEL_COMPONENT } }` on an array
    field (`ROW_LABEL_COMPONENT` from `@acme/mod-kit/payload`, kit ≥ 2.6)
    and its rows read "Backlog · backlog" (the row's `label`, `name` or
    `title`, then its `key`, plus an "archived" pill when `archived` is
    set) instead of "Row 01".
  - **Upgrading from kit ≤2.1:** settings used to be a separate global at
    `/admin/globals/mod-<slug>-settings`. On first boot the reconcile copies
    a saved global onto the module's row once (`settingsCopied`); the old
    URL redirects to the module page. The legacy globals stay registered,
    hidden, for one release.
- **A settings component:** for settings that live in the module's own
  Supabase tables, set `admin.settingsComponent: true` and export a client
  `AdminSettings` component from a `./admin` entry. It renders on the
  module's page inside the admin's Supabase + react-query providers
  (`ModAdminProviders`), so the module's own hooks work as the signed-in
  staff user. RLS still decides what they can do. **Build it with Payload's
  components**, not the app's: the admin doesn't load Tailwind, and lint
  rejects `@acme/ui` in `src/admin`. Use `Button`, `Pill` and `Banner` from
  `@payloadcms/ui` (add it to the module's dependencies) and the kit's panel
  classes, which the wrapper loads so the module ships no CSS:

  | Class                                                             | For                                       |
  | ----------------------------------------------------------------- | ----------------------------------------- |
  | `kit-panels`                                                      | several panels, stacked                   |
  | `card kit-panel`                                                  | one panel (`<section>`)                   |
  | `kit-panel__header`, `kit-panel__title`, `kit-panel__description` | its heading (pills go inside the title)   |
  | `kit-panel__body`                                                 | its content                               |
  | `kit-panel__actions`                                              | a row of buttons                          |
  | `kit-panel__muted`, `kit-panel__small`, `kit-panel__error`        | quieter text, smaller text, an error line |
  | `kit-panel__stats` (`dl`) with `kit-panel__stat` rows (`dt`/`dd`) | label and value rows (numbers)            |

  `modules/billing-adapter-stripe/src/admin/index.tsx` is the reference. A
  panel placed among the settings fields (a `ui` field with
  `modAdminComponent`) adds Payload's `field-type` class so it gets the same
  spacing as the fields around it (make its root a `div`: Payload's
  `:last-of-type` rule drops the margin of a lone `section`); help text with links goes in a field's
  `admin.components.Description` slot using Payload's `field-description`
  class (`modules/chat/src/admin` does both).

- **Components on your own collections' pages** (kit ≥ 2.9): a custom Save
  button, ⋯ menu items, a side-panel field. Modules can't add Payload
  import-map entries, so set `admin.components: true`, export
  `adminComponents` (a map of named client components) from `./admin`, and
  place them with `modAdminComponent(slug, name)` from
  `@acme/mod-kit/payload`:

  ```ts
  admin: {
    components: {
      edit: {
        SaveButton: modAdminComponent("billing", "PlanSaveButton"),
        editMenuItems: [modAdminComponent("billing", "PlanResyncMenuItem")],
      },
    },
  },
  ```

  The host renders them through one wrapper
  (`payload/components/ModComponent.tsx`) that looks the name up in the
  generated registry and passes Payload's props on. They may use Payload's
  hooks (`useDocumentInfo`, `useForm`, `useConfig`, …): the web app pins
  `@payloadcms/ui` to its own copy (`next.config.js`), so a module never
  gets a second copy with empty contexts. Same rules as a settings
  component: Payload's components only. `modules/billing/src/admin/plan-actions.tsx`
  is the reference.

**Access** (who may use a module): staff can set any menu item to
**Staff only** or **Non-staff only** (`nav-items` `audience`; manifest nav
entries may default it with `audience: "staff"` or `"members"`, the latter
on kit ≥ 2.5). Staff only hides the entry, on web and native, from users
without `profiles.is_staff`; Non-staff only hides it from staff (a client
portal's own pages, when staff reach the portal through other screens). For a module-wide rule, set
`access: { check: "mod_<slug>_<fn>" }`: a no-arg SQL function returning
boolean for the current user. Then:

- its menu entries are dropped (server-side on web, in `useNativeNav()` on
  native) when the check is false;
- its generated web layout redirects to `/a`;
- its native screens are wrapped in `withModuleAccess`, which sends the user
  home.

Checks fail closed. The UX gate is not the security boundary — the
module's RLS must enforce the same rule on its data.

Kit ≥ 2.11: `access: { check, nav: "mod_<slug>_<fn>" }` adds a menu-only
check. With `nav` set, the menu entries follow `nav` and the pages and
screens still follow `check`, so links keep working while the entry is
hidden. Projects uses it to drop its own menu entry for clients while the
client portal hosts it.

Kit ≥ 2.21.4: a single nav entry (a submenu child included) may name its
own `check: "mod_<slug>_<fn>"`, for an entry that only makes sense while a
feature is on. The web sidebar shows it only while the function returns
true for the current user, on top of its audience and the module's access
check (`lib/mod/nav.ts`). It is read from the generated defaults by the
row's key, never stored in the CMS, so staff can't edit it. The CRM's
**Partners** item uses `mod_crm_can_manage_partners` (Partners on, and the
person may manage them). Native ignores it; older kits show the entry.

**Services** (cross-module): declare `requires: ["notifications"]` and
import the provider's exported APIs directly — e.g.
`notify()` from `@acme/mod-notifications/server`, `usePremium()` from
`@acme/mod-billing`. `database.dml` whitelists DML on a dependency's tables
(or the tiny core whitelist: `tags`, `user_tags`) for edge functions that
follow the SQL contract.

**Host services** (kit ≥ 2.6): host code may not import modules, so a module
that the app itself must call sets `server.services: true` and exports
`services` (plain async functions) from `./server`. The generated
`modServices[slug]` exposes them; the host wraps them in a typed helper that
degrades when the module is absent. Billing's are the example
(`apps/nextjs/src/lib/mod/billing.ts`: entitlement, account deletion, anon
merge, new-user tags).

**Adapters** (kit ≥ 2.6): a module that plugs into another module's extension
point — a chat channel, a billing payment provider. Name it
`<target>-adapter-<x>`, `requires` the target, and:

- `adapter: { for: "<target>", server?: true, web?: "<export>", native?: "<export>" }`
  — contributions the TARGET calls out to. `adapter.for` must be in
  `requires`. `./server` exports `adapter`
  (the target's server contract); the generated registries register a lazy
  loader per adapter, so the target reads them with
  `getModAdapters<T>(target)` from `@acme/mod-kit/server` (loaded on first use —
  the Payload CLI never evaluates adapter server code). `adapter.web` /
  `adapter.native` name an export of `./web` / `./native`, read with
  `useModAdapters<T>(target)` from `@acme/mod-kit/react` (the host mounts
  `ModAdaptersProvider`, minus runtime-disabled modules). The target defines the
  contract types; it never imports its adapters.
- Adapters that only call INTO the target need no `adapter` field: chat's
  channel adapters call `handleChannelMessage()` from their webhook
  (`modules/chat/CHANNELS.md`). Billing's providers do both — billing calls out
  for checkout/portal/catalog sync, and they write through billing's core
  services (docs/BILLING.md).
- **Settings tab:** `cms.settingsTabFor: "<target>"` and export `settings =
defineAdapterSettings({ slug, target, name, fields, key? })` — a tab on the
  target's settings (Modules → target), stored under `adapter_<key>`. Adapter
  tabs are **staff-only** even when the target's settings are `publicRead`
  (`publicRead: true` opts in). Give a long slug a short `key`: Payload builds
  column/enum names from target + group + field and Postgres cuts identifiers
  at 63 characters. The target's settings must have a top-level `tabs` field
  (the compose throws otherwise).
- **Collection tabs:** `cms.hasCollectionTabs: true` and export
  `collectionTabs` built with `defineAdapterCollectionTab({ slug, target,
collection, label, fields })` — an unnamed tab on one of the target's
  collections (Stripe's ids on billing's Plans/Coupons). Unnamed, so adding or
  removing the adapter never moves columns; the collection needs a top-level
  `tabs` field.
- **Admin panel:** `admin.settingsComponent: true` on an adapter renders its
  `./admin` `AdminSettings` on the TARGET's page (e.g. the Stripe connector panel
  on Modules → Billing).

**Connectors serving several modules** (kit ≥ 2.21). **Naming:** a
single-target adapter keeps `<target>-adapter-<x>`; a tool used by several
modules is a connector: slug `<tool>`, repo `dream-con-<tool>` (the Slack
connector `slack` serves the Projects sync hub and AI Chat). It declares
`kitCompat: ">=2.21.0"` (older kits ignore the new keys) and:

```ts
kind: "connector",
adapters: [
  { for: "projects", server: true },
  { for: "chat", server: true, web: "SlackChannelSettings" },
],
cms: { settingsTabFor: ["projects", "chat"], hasCollectionTabs: true },
replaces: ["chat-adapter-slack"], // optional, see Lifecycle
```

- `adapters` replaces `adapter` (never both); each entry has the same shape.
  **Targets are optional**: they need not be in `requires`, and the
  generated registries skip a target that isn't installed (no import of it is
  generated), so the connector works with any subset of its targets.
- `./server` exports `adapters: { <target>: contract }`. The generated loader
  picks the target's entry (`pickModAdapter`), so each target still reads
  `getModAdapters(target)` and `useModAdapters(target)` as before.
- **Settings tabs:** `./payload` exports `settingsTabs`, an array of
  `defineAdapterSettings(...)` results, one per target (each with its own
  `target`); single-target adapters keep `settings`. Collection tabs for a
  target that isn't installed are left out.
- **Calling a target:** a connector can't import an optional target (a
  workspace dependency on an absent module breaks `pnpm install`), so it
  calls the target's `services` (manifest `server.services`) through
  `getModServices<T>(slug)` from `@acme/mod-kit/server`, which returns `null`
  when the module isn't installed. Type `T` yourself (a structural copy of the
  target's services), e.g. chat's `handleChannelMessage`. The generated server
  registry registers every module's `services` (`registerModServices`).
- **Offering something to any module:** `listModServices<T>()` returns every
  installed module's `services` as `[slug, services]` pairs, sorted by slug,
  for a seam open to any module rather than one named target. AI Chat uses
  it: a module whose services export `chatTools({ userId, isAnonymous,
channel, getPayload })` gives the signed-in web and app chat extra
  tools (`{ instructions?, tools: [{ name, description, kind?,
inputSchema, execute }] }`; kit ≥ 2.21.13, chat 1.8.1). Names must match
  `^[a-z][a-z0-9_]{0,63}$` and never replace chat's own tools. `kind`
  (kit ≥ 2.21.15, chat 1.8.2) is `read` (the default, runs at once),
  `write` or `destructive`: those two wait for the person's Approve in the
  web chat and the app chat (app builds from before chat 1.8.12 don't get
  them). Mark every tool that
  changes anything, since one without `kind` runs without asking. Channel
  chats (kit ≥ 2.21.16, chat 1.8.3) get them too, with `channel` set to the
  adapter's channel, but only for a contact the person verified (they sent
  a link code from it) in a 1:1 thread: `read` runs at once, a `write`
  call is held and `execute` runs only when the person replies with the
  6-digit code chat sends them, and `destructive` tools are web-only.
  The list is every installed module, switched on or not, so a seam like
  this asks the host service `isModuleEnabled(slug)` and skips a module
  staff switched off in /admin → Modules (chat 1.8.5 does: no tools from
  it, and a call it had waiting for a reply code is not run).
- `database.dml` and `triggersOn` still reach only `requires` modules'
  tables: a connector with optional targets writes to them through their
  services.
- /admin lists every connector on Connections under all the modules it
  serves (the generated `kind` and `connectorFor`); its panel
  (`admin.settingsComponent`) shows on each installed target's page.

**Connections ("Connect with …")** (kit ≥ 2.6): the host registers a connector
broker with `@acme/mod-kit/server`; a module calls `getConnectorBroker()` →
`startConnect(target, returnTo)`, `status(target)`, `forward(target, path, init)`,
`setWebhookTarget(target, url)` and `disconnect(target)` to use a connection that
meetdream.com holds for this site (Stripe for billing: Meet Dream is the Stripe
Connect platform and makes the site's Stripe calls for it). The site license key
never reaches the module, and no provider secret is stored in the app. `null` when
no broker is registered (tests, CLIs) — degrade to "not connected" and keep
env keys as the override. Protocol: `apps/nextjs/src/lib/mod/connectors-core.ts`,
docs/STRIPE.md §8.

**GitHub issue sync** (`getConnectorBroker()?.githubSync`, kit ≥ 2.6): for
modules that sync issues with repositories beyond the site's own update
repository (the Projects GitHub adapter).

- `startGrant(returnTo, forwardPath)` sends the site's owner to meetdream.com.
  They sign in with GitHub and tick the repositories they can write to in the
  Meet Dream AI App's installations; the browser comes back to
  `returnTo?github=sync-connected`.
- `access()` lists the granted repositories, plus the secret that forwarded
  webhooks are signed with.
- `token(repo)` returns a one-hour token for one granted repository: issues
  write, pull requests read, and org Projects, issue types and issue fields
  when the App has them. It never includes code access. The broker caches it
  until 5 minutes before it expires.
- `revoke(repo)` drops a grant.
- meetdream.com forwards the App's webhooks for granted repositories to
  `forwardPath`, a route in the module's `publicRoutes`. Each carries
  `X-GitHub-Event`, `X-GitHub-Delivery` and
  `X-Dream-Signature: sha256=<HMAC-SHA256 of the raw body, keyed with the
forwarding secret>`. Verify the signature with a constant-time compare
  before trusting the body. Failed deliveries are retried with backoff for
  about 10 attempts.
- Like `githubSync` itself (it's optional), every method degrades:
  `no_key` / `not_connected` mean "show Connect".

**Slack sync** (`getConnectorBroker()?.slack`, kit ≥ 2.21): for the Slack
connector, which serves the Projects sync hub (Slack lists) and AI Chat (a
workspace's channels). Meet Dream's Slack app holds the bot token; the site
never sees it. Contract: `packages/mod-kit/contracts/slack-connector.json`.

- `startGrant(returnTo, forwardPath, part)` sends the site's owner to
  meetdream.com to install the Slack app and grant `part`: `"projects"`
  (lists), `"chat"` (the workspace), `"notes"` (canvases) or `"huddles"`
  (channels whose huddle notes reach the site). The browser comes back to
  `returnTo?slack=sync-connected`.
- `access()` returns the granted `lists` (`{ listId, teamId, name }`),
  `canvases` (`{ teamId, canvasId, name }`), `channels` (`{ teamId,
channelId, name, huddles, notify }`), the `chat` workspace (`{ teamId }` or
  null), the app's `botUserId` (ignore its own messages) and `parts`, each
  part's `{ forwardPath, forwardSecret }`. Top-level `forwardPath` and
  `forwardSecret` are the projects part's (older brokers send only those, and
  empty lists for the rest). Fields a newer broker adds pass through.
- `call(scope, method, args)` makes one Slack Web API call (`method`, e.g.
  `chat.postMessage`) for a granted list (`{ listId }`), canvas
  (`{ canvasId }`), huddle file (`{ teamId, fileId }`), channel
  (`{ channel, teamId }`) or workspace lookup (`{ teamId }`); `data` is
  Slack's response body. A scope that isn't granted answers `not_connected`.
- `revoke(listId)` drops a list's grant.
- meetdream.com forwards Slack's events to `forwardPath`, signed like
  GitHub's (`X-Dream-Signature: sha256=<HMAC-SHA256 of the raw body, keyed
with the forwarding secret>`); verify it with a constant-time compare.
- Every method degrades like `githubSync`'s: `no_key` / `not_connected` mean
  "show Connect".

**Slots** (kit ≥ 2.6; native kit ≥ 2.11): module UI another surface
renders. Declare `slots: { web: { "<name>": "<ExportOf./web>" }, native: {
"<name>": "<ExportOf./native>" } }`; the host — or another module — places
`<ModSlot name="<name>" fallback={…} {...props} />` (`@acme/mod-kit/react`)
where it may appear and gets the module's component, or `fallback` when the
module is absent or runtime-disabled (`useHasModSlot(name)` tells you which).
One module per slot name and platform (collisions fail `mod sync`). Names
are `kebab-case`, optionally prefixed with the surface that renders them
(`client-portal.projects`). Billing's `premium-content` wraps premium post
bodies in its paywall (`components/content/post-detail.tsx`); Projects fills
`client-portal.projects` so the client portal shows a Projects tab without
importing Projects. Web slots come from the generated `modSlots` (enabled
modules); native ones from `modNativeSlots` (`apps/expo/src/app/(app)/_layout.tsx`).
The native root layout (`apps/expo/src/app/_layout.tsx`) also renders
`app.launch` around the whole app, before sign-in: the module filling it gets
the app as `children` and may show something else in its place (the webview
module's launch page — a web app with its own sign-in and menus).
The app's "You're all set" screen (`apps/expo/src/app/(app)/all-set.tsx`)
renders `sign-up.complete` under its **Get started** button, with no props:
one optional offer for someone who just signed up. Notifications fills it with
"Turn on push notifications".

AI Chat's lists of chats (web and native, chat ≥ 1.8.13) render
`chat.source-<slug>` before the title of a chat another module started, with
no props: a small icon that says where the chat came from. The module starts
such a chat by posting `source: "<slug>"` to chat's `POST /stream`; see
chat's own skill.

The signed-in web app shell (`app/(frontend)/(app)/layout.tsx`) renders three
slots a module can fill. Each takes one module, like every slot, and renders
nothing when no enabled module fills it:

| Slot          | Where                                                                                                      | For                                                                                    | Props                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `app.banner`  | a full-width strip above the header (`app/(frontend)/(app)/layout.tsx`), kit ≥ 2.21.24                     | a status banner with its own action, e.g. "Acting for another account · Stop"          | none                                                                              |
| `app.header`  | the header's right side, before the kit's own buttons (`components/site-header.tsx`), kit ≥ 2.21.24        | compact controls, e.g. an account switcher                                             | none                                                                              |
| `app.sidebar` | the last sidebar row, above the user menu (`components/app-sidebar.tsx`); hidden until the module draws it | one menu row that opens the module's own dialog (the feedback module's Quick Feedback) | `renderTrigger({ open, onOpen, label })`: draw the row with the kit's menu button |

`app.banner` and `app.header` pass no props: read the session and the current
workspace with the usual hooks (`useSession`, `useCurrentWorkspace`). Keep
header controls small (an icon button or a compact menu) so the page title
still fits on a phone. A banner should say what is going on in one line and
use `role="status"`, like the kit's own preview banner just above it.

**Rich text** (kit ≥ 2.11): render a Payload rich-text field with `RichText`
from `@acme/ui/rich-text`, the renderer the kit's own pages use, and pass your
collections' pages with `paths` so internal links to them resolve
(docs/DESIGN-SYSTEM.md §4.12). It works in server and client components.

**Host components** (kit ≥ 2.6): the inverse — core UI a module may embed.
The host registers them by name (`HostComponentsProvider`,
`components/mod-widgets-provider.tsx`; today `"auth-flow"`, the sign-in/sign-up
flow); a module renders `<HostComponent name="auth-flow" {...props}
fallback={…} />` (or reads `useHostComponent<P>(name)`), types the props it
passes, and must handle a host that doesn't provide it.

**Host services** (kit ≥ 2.6): the server side of the same idea, for a
module's RSC pages (`./web-server`), which can't import host code.
`getHostServices()` from `@acme/mod-kit/server` returns the viewer's RLS
session client (`getSessionClient`), the auth settings and the branding, or
`null` (tests, CLIs) — degrade. Kit ≥ 2.10 adds the optional
`getViewerEntitlement(supabase)`: whether the user behind an RLS client (a
route's `ctx.supabase`) has a paid plan, from billing when it's installed,
failing closed — so a module can gate on plans without requiring billing
(the chat paywall does). Kit ≥ 2.16 adds `getUserEntitlement(userId)`, the
same answer for a named account when there is no session (a linked chat
contact messaging from Slack or SMS). Kit ≥ 2.21.21 adds
`isModuleEnabled(slug)`: whether a module is installed and switched on in
/admin → Modules, for code that calls into any module's services. The host
registers them in
`apps/nextjs/src/lib/mod/host-services.ts`. Billing's `/checkout` uses them.
An rsc route can also set `metadata: "<export>"` so its stub re-exports a
`Metadata` from `./web-server` (title, robots), or, from kit 2.16,
`generateMetadata: "<export>"` for a title that depends on the route params
(a detail page). Both come from `./web-server`.

**Notifications are produced, not delivered, by your module.** Register your
categories in a migration (`mod_notifications_register_category`), emit with
`notify()` (TypeScript) or `mod_notifications_emit(...)` (SQL triggers and
definer functions), and put per-channel renderings (email subject/body/
reply-to, push overrides) in `payload`. The notifications module delivers on
the channels it supports today (in-app, Expo push) and picks up email and web
push when those ship, with no producer change. See
`modules/notifications/README.md` → Producer contract.

### Dashboard widgets (kit 2.13)

A module puts widgets on the member dashboard (`/a`) and on the `/admin`
Home from its manifest. Full contract, with examples:
`.claude/skills/build-module/reference/dashboard-widgets.md`.

```ts
dashboard: {
  member: [{                       // /a, owned by the dashboard module
    id: "upcoming", title: "Upcoming reminders",
    description: "Your next reminders.",
    web: "UpcomingWidget", native: "UpcomingWidget",
    sizes: ["1x1", "2x1", "2x2"], defaultSize: "1x1",
    audience: "everyone",          // | "staff" | "members"
    default: { order: 30 },        // false: Add widget only
  }],
  admin: [{                        // /admin Home (Payload's dashboard)
    id: "revenue-trend", title: "Revenue Trend",
    component: "RevenueTrendWidget",   // in ./admin `adminComponents`
    width: { default: "medium", min: "small" },
    audience: "admin", default: { order: 55 },
  }],
},
```

- **`/a`** is a grid each person arranges per workspace (drag, resize, add,
  remove, reset). Sizes: `1x1`, `2x1` (two columns), `2x2` (two columns, two
  rows). A person with no saved layout gets the staff default (Modules →
  Dashboard), else every widget with `default.order`. Saved layouts never
  gain widgets by themselves; new ones show in Add widget, marked New.
- A widget gets `ModWidgetProps { size, editing, workspaceId }`, frames
  itself with `DashboardWidgetCard` (`@acme/ui/dashboard-widget`) and fetches
  its own data under RLS. The layout key is `<slug>:<id>`: never rename an id.
- The host drops widgets of disabled modules, of modules whose `access.check`
  denies the person, and whose `audience` doesn't fit (staff previewing as a
  member count as members).
- **`/admin` Home** widgets are Payload widgets: width only, saved per person
  by Payload. The kit renders a module's component through `ModComponent`;
  it uses `@payloadcms/ui` only. The data-only `admin.home.stats`/`card`
  (below) stay the zero-code option.
- The old `widgets: { web, native }` still works as one 1x1 widget, id
  `main`, order 100. Deprecated; removed in kit 3.

The host wires the generated widget registry through `@acme/mod-kit/react`'s
`ModWidgetsProvider`; the dashboard module renders `useModWidgets()`. /admin
gets the metadata-only `modDashboardCatalog` through
`ModDashboardCatalogProvider`.

### Validation

`pnpm mod sync` validates every module before it writes anything
(`tooling/mod/src/manifests.ts`, `packages/mod-kit/src/validate.ts`) and
lists every problem it finds. Besides the zod schema (`manifest.ts`):

- **Package:** `package.json` name is `@acme/mod-<slug>` and its version
  matches the manifest's; `kitCompat` includes the kit's version;
  `native.plugin` needs `app.plugin.js` and its export.
- **Env:** `env.hasServer`/`hasClient` need a `src/env.ts` exporting that
  shape, with keys under the module's prefix.
- **Names:** tables `mod_<slug>[_*]`, access functions `mod_<slug>_*`, edge
  functions `<slug>-*`; no two modules claim the same table, app path,
  mount, slot, edge function, CMS slug or module slug.
- **Dependencies:** everything in `requires` is installed (a connector's
  `adapters` targets are optional and not checked); a module and a module
  it `replaces` are never installed together;
  `database.dml` and `database.triggersOn` name only tables of required
  modules or the core whitelist.
- **SQL** (migrations and `drop.sql`): DDL only on `database.tables`, DML
  only on own or whitelisted tables, triggers on foreign tables declared and
  named `mod_<slug>_*`, never DDL on the kit's own tables.
- **Dashboard widgets:** unique ids, `defaultSize` in `sizes`, no repeated
  size, a component for an enabled platform, not both `widgets` and
  `dashboard.member`; admin widgets need `admin.components`, can't reuse a
  stat id, and their default width sits within `min`/`max`.

Definer-function guards are checked by `pnpm test:rls`, not by sync.
The `build-module` skill's `reference/manifest.md` lists every field with its
default and the kit version that added it.

## Lifecycle

```bash
pnpm mod create <slug>            # working scaffold (table+RLS, hooks, screens,
                                  #   widget, settings, ping route, tests)
pnpm mod add <url[#vX.Y.Z]|.zip>  # vendor + validate + snapshot + lock + sync
pnpm mod add dream:<slug>[@x.y.z] # from the Dream registry (below); a bare
                                  #   `pnpm mod add <slug>` means the same
pnpm mod update <slug> [--to vX.Y.Z] [--from <url|dream:<slug>>] [--continue]
pnpm mod remove <slug> [--keep-data]
pnpm mod list | status [--json] [--check]
pnpm mod eject <slug> --repo <url> [--resume <dir>]
                                  # publish: pushes the module's tracked and
                                  #   non-ignored files (never node_modules/ or
                                  #   .cache/) + a .gitignore; on a failed push
                                  #   it keeps the repo and prints --resume <dir>
pnpm mod payload-migrate <slug> <desc>
pnpm mod sync                     # after ANY change under modules/
```

Locally, `add`, `update` and `remove` then **apply** the change to your running
stack: `supabase migration up --local` (only the new migrations; your data stays),
`pnpm db:gen-types` and `pnpm cms:gen-types`, so the module is ready to preview.
Payload's dev push creates its collections when the dev server next boots. The
apply step is skipped with `--no-apply`, in CI / GitHub Actions (module-ops.yml
regenerates types on its runner), after a conflicted update, and when the local
Supabase isn't running (it prints the catch-up command).

**Migrations are expand/contract.** Updates go live one at a time and can be
reverted, but migrations only run forward, so every migration (kit or module)
must keep working with the previous release's code: add tables and columns
first, and drop, rename, retype or make columns NOT NULL only in a later
release. A migration that does contract must say so with a
`-- dream:contract <why>` comment; automatic merging sends those to review.
`tooling/mod/src/migration-safety.test.ts` enforces it on every migration
(files shipped before the rule are grandfathered), and `pnpm mod remove`
marks its teardown migration.

**Replacing a module** (`replaces`, kit ≥ 2.21). A module may take over an
installed one, e.g. the `slack` connector replacing `chat-adapter-slack`, or
a `github` connector replacing `projects-adapter-github`:
`replaces: ["chat-adapter-slack"]`. `pnpm mod add` of it, in the same run:

- refuses while another installed module `requires` the old one, and when a
  connector would replace a module that owns tables (tables are named after
  their module, so nothing can take them over; only table-less modules can
  be replaced by a connector);
- removes the old module the `--keep-data` way: its folder, edge functions
  and `refs/mod-base/<old>` go, but there is **no drop migration and no
  Payload drop scaffold**, and it is tombstoned in `modules.lock`;
- copies its migration pins in `modules/.mod-lock.json` to the new slug's
  keys (same version, target and hash), so the new module's identical
  Supabase migrations (same file name and SQL) count as applied instead of
  running again. A file with the same name and other SQL fails `mod sync`;
- keeps its Payload migrations registered in
  `apps/nextjs/src/payload/migrations/index.ts` when the new module ships
  them under the same names (the generated copies in that folder are then
  the new module's, byte-identical, and Payload's ledger already has them);
  any it doesn't ship leave the index (their ledger rows stay). Ship the old
  module's Payload migrations unchanged, and keep its settings storage key
  (`defineAdapterSettings({ key })`, e.g. `key: "chat-adapter-slack"`), so
  its settings columns and data stay where they are.

`validateManifestSet` rejects a set holding both modules, and the install PR
waits for a person's review like a removal (its title says "replaces …").

**Payload snapshots after parallel branches.** `payload-migrate` (like
`pnpm cms:migrate:create`) diffs the Payload config against the **newest
`.json` snapshot** in `apps/nextjs/src/payload/migrations/`, not against the
database. When two branches each add a Payload migration, the later snapshot
only knows its own branch's change. After the merge, the next migration then
re-emits SQL the other branch already shipped. Don't commit that SQL a second
time: it fails a fresh database with "already exists". Instead, generate a
`sync_snapshot_*` core migration, check that its SQL is exactly what an
existing migration ships, and empty its `up`/`down` so it carries only the
merged snapshot (see `20261127_174251_sync_snapshot_after_billing_adapters`).

In the kit's repository `pnpm test` catches a stale snapshot before the next
migration does: `apps/nextjs/src/payload/migration-snapshot.test.ts` builds
the schema from the config and fails when it differs from the newest snapshot,
listing each table, column and enum that differs. It needs no database. In an
app it only reports: a module added from a registry brings its migrations
without a snapshot, and a kit update brings snapshots that don't know the
app's own lists. It also only reports in the kit's CI for an official module
(`pnpm mod ci`), where the module under test was added the same way.

`pnpm mod remove` leaves the removed module's snapshots in the host
directory, so that test fails after a module with Payload tables leaves the
kit. Delete the module's leftover snapshots. If the test still fails, a later
snapshot also describes the module's tables: add a `sync_snapshot_*` migration
as above.

Updates are a three-way merge (base = `refs/mod-base/<slug>` pinned in the
lock, ours = your possibly-modified copy, theirs = upstream) — local edits
survive clean updates; conflicts get standard markers + `--continue`
(module-ops.yml passes `--keep-release` instead: the conflicted file takes
the release's version and your edit is saved as
`.dream-update/conflicts/<file>.app.patch`, so the update PR still syncs
and builds — docs/UPDATING.md → Finishing an update).
Each update chains the new pristine base onto the previous one (old bases
stay reachable, and `git push origin 'refs/mod-base/*:refs/mod-base/*'` is a
fast-forward). `update` needs **git 2.40+** (`git merge-tree --merge-base`);
on older git — including Apple's bundled 2.39 — it stops before changing
anything (macOS: `brew install git`).

### Where modules come from (registry-first)

**The Dream registry is the default origin for every module it lists**, free
or paid. When the registry's catalog has a module (matched by slug, or by
the GitHub repo URL you passed) and this kit can take one of its releases:

- `pnpm mod add <github-url>` installs it **from the registry**;
- `pnpm mod update <slug>` of a module added from GitHub updates **from the
  registry** and moves its lock origin there (`{ type: "registry", …, repo }`
  — the GitHub repo is kept as the fallback);
- `pnpm mod status --check` (and so the daily auto-update) checks the
  registry instead of `git ls-remote`, so a **private module repo needs no
  token access**.

If the registry can't serve it — not signed in (`DREAM_TOKEN` on a laptop;
in `module-ops.yml` the run signs in by itself), the plan doesn't include it,
a network error — the CLI warns and **falls back to the GitHub repo** (the
one you installed from, or the catalog's public repo for free modules).
Modules the registry doesn't list, zips and local modules are unaffected.

`--from` forces an origin for one update and records it in the lock, e.g.
`pnpm mod update crm --from dream:crm`, or `--from <github-url>` to move a
module back to GitHub (the next update goes registry-first again). `--from`
never falls back. In `module-ops.yml`,
put the origin in the `source` input of an `update` run.

**Dependencies install together.** `pnpm mod add <source>…` takes several
sources, and any module a source `requires` that isn't installed is fetched
from the Dream catalog and installed in the same run, first
(`tooling/mod/src/install-set.ts`): `pnpm mod add dream:projects-adapter-github`
on a site without Projects installs both. Nothing is copied when a dependency
can't be fetched (not in the plan, no release for this kit), and the error
names it. From /admin it is one pull request; its marker lists the extra
modules (`also`) and its title says "(with projects)". If another update
merges first and the install PR stops merging cleanly, the merge job starts
the same install again from the latest code and closes the stale PR
(`refreshable` in `ops/merge.ts`; registry installs only).

**Versions of required modules (kit ≥ 2.11.2).** `requires` names a slug;
`requireVersions` adds the release a module needs, when it uses something a
dependency added later:

```ts
requires: ["crm"],
requireVersions: { crm: ">=1.4.0" }, // each key must be in requires
```

`mod add`, `mod update` and `mod sync` check it against what's installed and
stop with the update to run first, before copying or merging anything:
"[client-portal] needs crm >=1.4.0; crm 1.2.1 is installed — update crm
first (pnpm mod update crm)". Kits older than 2.11.2 ignore the field (they
still catch a missing table or column at validation, less clearly).

### Updating modules in order

Each update runs on its own branch from the default branch, so a dependent
built while its dependency's update is still unmerged is built against the
old dependency. Updates therefore go **dependencies first**, from one click:

- `mod status` marks a module whose required module has an update of its
  own with `waitsFor` (`updateWaitsFor` in `@acme/mod-kit`); the Updates bar
  and the Modules screen show it as "after CRM", or "after the kit update"
  when its newest release needs the newer kit.
- **Update all** (and a waiting module's **Update to x after CRM**) sends
  one `queue` run. `pnpm mod ops queue` (`tooling/mod/src/ops/queue.ts`)
  starts what can go now — the kit, and modules whose required modules are
  current — and adds what it needs first when you update one module. The
  waiting slugs ride in the hidden marker (`then`) of the PRs it starts and
  of the open PRs they wait for.
- When one of those PRs merges (by the merge job or by you), the
  `after-merge` job runs the queue again with that PR's `then`: the modules
  it unblocked start, with the same approval (`dream-approved`), and the
  rest ride on. A chain (adapter → projects → …) goes one step per merge.
- The daily check queues every outdated module the same way. Paused modules
  and skipped versions neither start nor hold anything up.
- A queued module only waits for PRs that eventually merge: if its
  dependency's PR is closed or stays red, it starts with the next daily
  check after the dependency is current, or with **Update** again.
  `remove` refuses while another installed module `requires` the target,
  generates the drop migrations (Supabase + a best-effort cms scaffold), and
  tombstones the lock (pinned migration versions are never reused).
- **Moving a preinstalled module out of the kit** (to the registry) is not a
  `remove` when the module never shipped in a kit release. Apps never had it,
  so the kit takes its synced migrations, its pins in `modules/.mod-lock.json`
  and any drop migrations out instead. Otherwise apps would create and drop its
  tables, an app that already installed it from the registry would lose its
  data, and a later install would reuse the old pins, which are already
  applied and dropped, so its newer migrations would fail on missing tables.
  Check by installing it into a clean kit clone: `pnpm mod ci <module> --rls`.
  Once a kit release has shipped the module, use `remove`.

## Admin panel + automatic updates

Four places in `/admin`, all admin-only:

- **Updates available**, a bar above every admin page while the starter
  kit or an installed module is behind its newest release
  (`payload/components/updates/UpdatesAlert.tsx`, one of the `header` bars
  in `alerts/HeaderBars.tsx`; data from
  `GET /api/modules/outdated`, rules in `lib/mod/outdated-core.ts`). It
  lists each one (`2.5.0 → 2.6.0`, with its PR when one is open) and offers
  **Update** (one item) or **Update all**, which sends one `queue` run for
  every item without an open PR: dependencies first, the rest started as
  they merge (→ Updating modules in order). As with Update on the Modules
  screen, the click approves the module PRs; the kit PR follows
  **Merge updates automatically**. The kit counts as behind when GitHub's
  latest `dream-starter-kit` release (cached for an hour) is newer than
  `KIT_VERSION`, which is the release `kit-update` would merge. Modules count
  when installed from GitHub, or from the Dream registry while the license
  covers them, and the catalog's `latest` is newer. Bundled and pinned
  modules, paused slugs and skipped versions are left out. A module whose
  newest release needs a newer kit (`kitCompat`) shows "after the kit
  update", and one whose required module has an update shows "after CRM";
  both start by themselves once that PR merges. Dismissing hides the bar until a newer
  version appears.
- **Updates** (`/admin/updates`, under System in the sidebar): the starter kit and module
  updates in one list, two switches, the GitHub connection and the license.
- **Modules** (`/admin/collections/kit-modules`): installed modules, their
  settings, **Install Module** (the Dream catalog), **Update** and
  **Remove module…**. The **Install Module** drawer shows the catalog as
  two columns of cards in Payload's own components: **Install** turns into a
  spinner with the install's stage at once (Starting → Preparing → Running
  checks → Deploying, linking to the run or PR), then an **Installed** pill,
  and the drawer stays open so several modules can install at once. Clicks
  within a few seconds go out as one run and one PR (`sources` on
  `POST /api/modules/ops`). A module that is already installing can't be
  requested again (the route answers 409). A card whose `requires` aren't
  installed says "Also installs …" and installs them with it, or waits while
  one is already installing on its own. Stages come from the run-name, the
  PR marker (`slug` + `also`) and recently merged PRs
  (`lib/mod/install-state.ts`); the drawer polls every 10 seconds while
  anything is in flight.
- A **Connect GitHub** step in Home's Finish Setting Up card, and an alert,
  while GitHub isn't connected.

### Where a module shows in the sidebar

The `/admin` sidebar is made of the kit's sections (`ADMIN_SECTIONS` in
`@acme/mod-kit`; docs/CMS.md → Admin sidebar) plus a **Modules** zone. A
module chooses in its manifest:

```ts
admin: {
  section: "commerce", // one of the kit's sections; default "module"
  ownsSection: true, // link "<Name> Settings" in that section
  navBadges: true, // ./admin-server exports count pills
},
```

- **`section`**: where the module's collections go. With the default,
  `"module"`, they get a group named after the module in the Modules zone,
  with a **Settings** link when the module has settings. A module with no
  collections has no group; it is reached from System → Modules.
- A single collection can still place itself with `inSection()` or
  `childOf()` (docs uses `section: "content"`; chat's Skills use the default).
  A hand-written `admin.group` string stops the app at boot with a message
  naming the collection.
- **`ownsSection`** (needs a real section and `cms.hasSettings`): the
  module's settings page is linked in that section as "<Name> Settings".
  Billing owns Commerce.
- **Disabled modules** leave the admin: the generated registry wraps each
  module's collections in `placeModuleCollections(..., isModuleDisabledCached)`,
  which sets `admin.hidden` while the module is switched off on its Modules
  row (`lib/mod/disabled-cache.ts`; the row's `afterChange` hook updates it).
- **`navBadges`**: a server-only `./admin-server` entry exports
  `navBadges: NavBadgeProvider` (`@acme/mod-kit/admin`), returning
  `{ path, count, tone? }` for admin paths such as
  `/collections/mod-billing-subscriptions`. Run every query as the user
  (`overrideAccess: false`, pass `req`), so a pill never counts what that
  person can't open. `modules/billing/src/admin-server` is the reference
  (past-due subscriptions). The entry is listed in the generated
  `apps/nextjs/src/mod/registry.admin-server.generated.ts` and banned from
  the Expo bundle by lint.

### Module pages, All Settings and Connections

- **A module's page** is `/admin/modules/<slug>` (System → Modules links
  each row there): its name, version and whether it's on, what it reports as
  needing someone, its Home tiles, and links to its lists and connectors.
  The kit draws it from what the module already declares; there is nothing
  to write. Its tabs are **Overview · its lists · Settings**.
- **Settings** is the module's row in the Modules collection
  (`/admin/collections/kit-modules/<id>`), Payload's own document page, with
  the same tabs on top. `/admin/modules/<slug>/settings` and
  `/admin/module-settings/<slug>` both go there, so link to those, never to
  a row id. **Enabled** asks before turning a module off.
- **All Settings** (`/admin/settings`, first in the Settings section and in
  the gear menu) is one page of cards: the kit's settings, connections,
  modules and the system pages, each with its state.
- **Connections** (`/admin/connections`, kit ≥ 2.21.9) lists **every
  connection the site can have** (docs/CONNECTIONS.md): the kit's own
  (Supabase, the database, Vercel, GitHub, cron, the AI Gateway, email,
  storage, Turnstile, sign-in providers, Stripe, Expo push, MCP), the
  installed **connectors**, the connections modules declare
  (`admin.connections`, below) and connectors not installed yet. Connectors
  are modules that plug into others (`kind: "connector"`, or `adapter`,
  `adapters` or `cms.settingsTabFor`); a connector serving several modules
  shows once, "Used by" each.
  They have no sidebar link; they are named "<Service> Connector" and their
  settings are a tab on their parent module's settings. A connector says
  whether it's connected by exporting `connection: ConnectionProvider` from
  `./admin-server` (manifest `admin.connection: true`); Stripe does
  (`modules/billing-adapter-stripe/src/admin-server`). One that doesn't
  report shows Not Checked.
- **A module's own connections** (an API key, an outside account): declare
  them in `admin.connections[]` (`{ id, name, category, required, uses,
envVars, settingsPath?, check?, docs? }`) and, for a status check, export
  `connections: ModuleConnectionChecks` (checks by id) from `./admin-server`.
  Each shows as a card `#<module>:<id>`; with only `envVars`, it's
  Connected when every variable is set. Never return a secret in a
  `detail`. docs/CONNECTIONS.md → Module connections.

### Alerts, setup steps and Home

The admin Home (`/admin`) is Payload's dashboard with the kit's widgets:
**Needs Attention**, number tiles, **Finish Setting Up**, Recent Drafts,
Latest Comments, one card per module, then Payload's list of collections.
Staff can rearrange it (Dashboard → Edit Dashboard); the starting layout
differs for admins and other staff (`lib/admin/home-widgets.ts`). Alerts
also show in the **Alerts** button at the top right of every page and on
`/admin/alerts`, where anything but a critical alert can be snoozed (kept in
that person's Payload preferences).

A module joins in with **data** first: the kit draws these widgets with
Payload's components, so all modules look the same. (For a chart or list the
data providers can't draw, ship a widget component: `dashboard.admin`, see
Dashboard widgets above.) Turn each on in the
manifest and export it from the server-only `./admin-server` entry
(`@acme/mod-kit/admin` has the types):

| Manifest `admin.*`            | `./admin-server` export                                    | Shows as                                                                                                                |
| ----------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `navBadges: true`             | `navBadges: NavBadgeProvider`                              | Count pills on sidebar links                                                                                            |
| `attention: true`             | `attention: AttentionProvider`                             | Alerts: Home, the Alerts button, `/admin/alerts`, and the bar above the page when `critical`                            |
| `setupSteps: true`            | `setupSteps: SetupStepProvider`                            | Steps in Finish Setting Up                                                                                              |
| `home.stats: [{ id, label }]` | `homeStats: HomeStatsProvider`                             | Number tiles (widget slug `<module>-<id>`), on Home and the module's page; `home: false` keeps one off the default Home |
| `home.card: true`             | `homeCard: HomeCardProvider`                               | The module's card (widget slug `module-<module>`)                                                                       |
| `connection: true`            | `connection: ConnectionProvider`                           | A connector's status on Connections and All Settings                                                                    |
| `connections: [{ id, … }]`    | `connections: ModuleConnectionChecks` (when `check: true`) | The module's own cards on Connections (docs/CONNECTIONS.md)                                                             |
| `listStats: true`             | `listStats: ListStatsProvider`                             | Up to four numbers above one of the module's lists, each a link that filters the list                                   |

```ts
// modules/billing/src/admin-server/index.ts
export const attention: AttentionProvider = async ({ req }) => {
  const pastDue = await count(req, "mod-billing-subscriptions", {
    status: { equals: "past_due" },
  });
  return pastDue === 0
    ? []
    : [
        {
          id: "past-due",
          severity: "warning",
          title: `${pastDue} subscriptions are past due`,
          description: "Members keep access until the provider stops retrying.",
          count: pastDue,
          shortLabel: "Past-Due Subscriptions",
          href: "/collections/mod-billing-subscriptions?where[status][equals]=past_due",
          actionLabel: "Review",
        },
      ];
};
```

Rules:

- Run every query **as the user** (`overrideAccess: false`, pass `req`). A
  number that needs every member's rows in an RLS table is a server-side
  count with the service-role client, returning only the number (chat's
  conversations).
- An alert is something a person must act on, true right now. `critical`
  means it is costing the site now: it can't be snoozed and takes the bar
  above every admin page. `success` reports something that just finished
  (the site registered): a green banner that hides itself 24 hours after
  its `since` time. Never a promotion or a tip. Default audience is
  admins; set `audience: "staff"` for what editors can fix.
- Providers run in parallel with a time limit; one that is slow or throws is
  logged and left out. Alerts are cached per person for a minute.
- A disabled module's alerts, steps, tiles and card are not shown.
- The kit's own alerts are open reports, comments waiting for approval,
  failed push notifications, failed background jobs, available updates,
  GitHub not connected, a theme whose colors the admin can't use, a public
  site without a site license (and a success banner once it registers), a
  CMS with no starter content, and each **required** connection that is
  missing or broken (critical on production; it links to its card on
  `/admin/connections`) (`lib/admin/attention-server.ts`).

### The admin assistant

One module per site can provide the **admin assistant**: a panel docked to
the right of /admin. It opens from the header button (⌘/Ctrl + I) or
from a composer under the greeting on Home, and stays open while you move
between pages. It can expand across the content area, and on phones it
fills the screen. AI Chat provides it.

The kit draws the dock and keeps whether it's open and expanded; the
module's `./admin` parts draw what's inside (manifest `admin.components`):

```ts
// module.config.ts
admin: {
  components: true,
  assistant: { component: "Assistant", composer: "AssistantComposer" },
},
```

- `component` gets `AdminAssistantProps` (`@acme/mod-kit/admin`):
  `expanded`, `onToggleExpand`, `onClose`, `label`, and `request`, the
  latest open request (act on each `id` once).
- `composer` (optional) is drawn under Home's greeting and hidden while the
  panel is open. It calls `openAdminAssistant({ expanded: true, message })`
  to hand the message over; `{ view: "conversations" }` opens the list of
  past ones.
- The header button and the composer show only for staff, and only while
  the module is enabled. Use Payload's components and plain CSS, as in the
  rest of /admin.
- For tools, the module's route uses `ctx.host.mcp` (above).

`pnpm mod sync` fails when two modules declare an assistant.

### Adding a tab to one of the kit's pages

A module can add a tab to a kit collection's edit page without the kit
importing it: export `collectionTabs` from `./payload` (manifest
`cms.hasCollectionTabs: true`) with `target: "core"`.

```ts
// modules/billing/src/payload/collection-tabs.ts
export const collectionTabs = [
  defineAdapterCollectionTab({
    slug: "billing",
    target: "core", // one of the kit's own collections
    collection: "users",
    label: "Subscriptions",
    fields: [
      {
        name: "subscriptions",
        type: "join",
        collection: "mod-billing-subscriptions",
        on: "user",
      },
    ],
  }),
];
```

The generated registry exports these as `modCoreCollectionTabs`, and
`payload.config.ts` merges them into the kit's collections
(`composeCollectionTabs`). The tab is unnamed, so its fields sit at the
document root, and it comes after the collection's own tabs. The target must
have a top-level `tabs` field (Users does); a tab for a collection that
isn't there stops the app at boot. Prefer a **join** (nothing is stored on
the kit's collection); a stored field means a Payload migration when the
module is added or removed. Adapters use the same helper with their target
module's slug (the Stripe ids on billing's Plans).

### Connect GitHub (once)

Updates and installs happen as **pull requests on your repository**, opened by
the **Meet Dream AI** GitHub App. The owner connects it once: on the
founder's `/cms-setup/connect-code` step after the first sign-in, or with
**Connect GitHub** in Updates. GitHub asks which repository; pick only this
app's repository. Nothing is stored in the repository or in env:

- The app's server asks meetdream.com for a **one-hour token** for that one
  repository, using the site's own license key (`lib/mod/updates.ts`). It
  can start `module-ops.yml` and read pull requests and runs, but can't push
  code.
- `.github/workflows/module-ops.yml` signs in with its **GitHub Actions OIDC
  token** (`id-token: write`; `.github/actions/dream-session`). meetdream.com
  checks it comes from this repository's own `module-ops.yml` on a branch,
  never a fork or a pull request, and answers with a one-hour token plus the
  owner's settings.
- Removing the app on GitHub ends access at once; Updates then shows
  **Connect GitHub** again.

Until GitHub is connected, Modules is read-only (catalog cards show the
`pnpm mod add dream:<slug>` command), paid modules are hidden, and every
`module-ops.yml` job ends with a notice. On localhost the site never
registers with meetdream.com, so none of this appears; develop with the CLI.

### Finish connecting your services

After the update settings, the founder's `/cms-setup/services` step (and
`GET /api/health/setup`, staff-only) checks what this deployment still needs
from its host and database (`lib/setup/services-core.ts`):

| Check                    | Done when                                                                                                                                                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Your site's address      | the app resolves a public URL (`NEXT_PUBLIC_SITE_URL` or Vercel's production URL)                                                                                                                                                |
| Sign-in links and emails | Meet Dream configured Supabase Auth for the site (below)                                                                                                                                                                         |
| File uploads             | S3 keys are set, or Supabase Storage works with the service key                                                                                                                                                                  |
| Scheduled jobs           | Supabase Cron is set up and reaching the app: the jobs exist, the app stored its URL + cron secret in Vault on boot, and the latest call succeeded (`kit_scheduler_status()`). No `CRON_SECRET` needed — it's derived when unset |

**Connect Supabase** fixes the sign-in row: Supabase asks the owner to allow
Meet Dream's OAuth app, then meetdream.com sets the project's auth site URL,
adds this site and the Expo deep link to its redirect URLs, and applies the
kit's email templates (meet-dream `docs/PAID-MODULES.md` → First install). The
token is used once and not kept. The step is skipped when everything is done,
and on localhost.

The app accepts the Vercel Supabase integration's variable names as its own:
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the anon key and
`SUPABASE_SECRET_KEY` for the service-role key.

### What happens automatically

| Switch (Updates)                | Default | What it does                                                                                                                                            |
| ------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Automatic updates**           | on      | The daily run (06:23 UTC) opens a PR for each outdated module and for a new kit release                                                                 |
| **Merge updates automatically** | on      | A PR merges itself once every check passes, including `integration` (Supabase, RLS, Playwright) and commit statuses such as Vercel's preview deployment |

The founder picks one of three presets on `/cms-setup/app-updates`: install
automatically (both on), review each update (merge off), or I'll update it
myself (both off). **Install** or **Update** clicked in `/admin` is an
approval: that PR merges once its checks pass whatever the switch says, and
so does **Merge now** on a PR in Updates.

The `merge` job (`pnpm mod ops merge`, `tooling/mod/src/ops/merge.ts` →
`decideMerge`) runs after every CI run on an update branch and daily. It
merges **one PR per run**, oldest first: kit PRs with a **merge commit**,
module PRs **squashed**. It **never** merges, and labels `dream-review` with
a comment saying why:

- merge conflicts (`dream-update-conflicts`) or a removal (`dream-remove`);
- no checks ran, or a check failed;
- a major version, a migration that drops or changes existing data
  (expand/contract, see Conventions in CLAUDE.md) or a change under
  `.github/workflows/`;
- code whose source wasn't verified (a kit release's build attestation, a
  registry download's sha256);
- a paused module or a skipped version (**Skip this version** in Updates);
- while Meet Dream holds merging, fleet-wide or for that release.

It also waits for a kit release's **72-hour soak** (Meet Dream's own canary
sites get it first) and for a review your branch protection requires: the app
is never given a bypass. After a merge it watches the production deployment
GitHub records for the merge commit, then asks the site's own
`/api/health/db` (the URL comes from Meet Dream): a deploy that builds but
fails at boot, say on a migration, counts as failed too. **A failed deploy
pauses automatic merging** for the site (Updates shows why, with **Resume**)
and is reported to Meet Dream, along with every merge, failure and conflict.
A green update that waits for your review is reported as `ready`, and failing
checks that were already failing on your default branch as
`checks_failed_base_red`, so Meet Dream's per-release hold only counts
failures the update caused.

Every op runs the same CLI a developer would and enforces **path
confinement**: an op may only write `modules/<slug>/**` plus known sync
outputs; the apps' `package.json` only for `"@acme/mod-<slug>":
"workspace:*"` lines. Route pages a module mounts anywhere in the web app
(`/feedback`, `/embed/<slug>`, `/a/<slug>`) are checked by content: each must
be exactly the page or layout `mod sync` generates
(`pnpm mod ops verify-route-stubs`). The op starts a local Supabase on the runner, so
`db:gen-types` includes the module's tables. Installs started from `/admin`
may only use Dream catalog sources (`dream:<slug>`); installing from a GitHub
URL or a ZIP is CLI-only, for module authors.

**Kit updates (free).** The daily run also checks the Dream Starter Kit
(`kit-update` job): when the kit has published a newer release (a `vX.Y.Z`
tag whose build attestation verifies; never `main`, never a pre-release), it
merges it into one `dream/kit-update-<date>` branch, or refreshes the open
one. Conflicts in generated files (lockfile, types, migration bundles,
`*.generated.*`) take the release's side, and everything is regenerated, so
a clean kit PR can merge with no local work. Real conflicts keep your side,
with the release's change saved under `.dream-update/conflicts/` for one
finishing step (docs/UPDATING.md → Finishing an update); no markers are
committed, so the PR still regenerates and builds. It is skipped in the kit
repository itself.

**Cost.** An update PR runs your full CI: about 25 minutes of GitHub Actions
time (estimate), which fits a free private repository's 2,000 minutes a month.

PRs opened before this release (branches `mod/*` and `sync/upstream-*`) are
still listed and never merge themselves.

## Site license

Every deployment gets a **free site license key** from meetdream.com, so kit
updates and free modules work without anyone creating or pasting a key:

1. **First CMS seed.** Right after the founder's `/cms-setup` seed finishes,
   `lib/dream/site.ts` registers the site:
   - It asks the registry for a signed challenge and serves the nonce at
     `/.well-known/dream-site.json`. The registry fetches it to confirm that
     the request really comes from this domain.
   - It sends the site's report (below): the domain, whether it is
     production, staging or development, the kit version, the repository,
     the owner's email (the person with the Owner role, else the earliest
     admin) and the other admin/editor emails, each marked admin or not.
   - The registry returns the site key. It is stored in the admin-only
     **System → Site License** global, which shows only its prefix: the full
     key never leaves the server (rotate it from meetdream.com).
2. **Daily.** The `dream-site-report` Payload job reports in (Supabase Cron
   runs the Jobs Queue; `/api/cms/dream-site/report` does the same on demand,
   guarded by the cron secret). Without the scheduler, a staff visit to
   `/admin` does it at most once a day. Each report sends the same body as
   registration, owner included, so a new owner or admin is seen. If the key was rotated, the site registers again.
3. **Upgrading.** The founder signs in at meetdream.com (their account was
   created with that email, unconfirmed and with no email sent). Under
   **/a/modules → Your sites** they choose **Use my plan on this site**. A
   site key never inherits a plan on its own.

**No key yet?** Deployments set up before site licenses existed never ran
the post-seed registration, and a failed attempt otherwise waits a day for
its retry. **System → Site License** shows the license's state in the side
panel (Active / Not Registered, key prefix, last report, last error) and a
**Register** button while there is no key, then **Report Now** (admin-only;
`POST /api/cms/dream-site/register`). It registers or reports right away and
shows the registry's error if it fails.

**What the panel shows from the registry.** Register and the check-in also
read what the registry replies about the site (`registryDetailsFromReply`
in `lib/dream/site-core.ts`; every field optional, unknown fields ignored)
and keep it on the global (`siteKind`, `licenseSource`, `licenseUntil`,
`productionDomain`). When the registry has sent any of it, the side panel
adds:

- the site's kind as a badge (Production, Staging or Development; a kind it
  doesn't know shows no badge) and, for a staging site, "Staging site for
  _domain_" when the registry names its production site;
- where the license comes from: "License: your plan" (the owner's plan; the
  registry's source `owner`), "License: assigned from another account"
  (`assigned`), "License: Free" (no source), or "License: a provided plan"
  for any other source. "until _date_" follows only when the reply carries
  an end date;
- a one-line connections summary ("4 of 6 connected", plus required missing
  and errors) linking to `/admin/connections` (docs/CONNECTIONS.md). It uses
  the last connections run Home's alerts keep (up to five minutes old), or
  runs the checks once (waiting at most 4 seconds).

A registry that sends none of these (an older one) leaves the panel as
above. A reply that has some of them replaces all four, so a detail the
registry stops sending is cleared.

The request and reply shapes are a shared contract,
`packages/mod-kit/contracts/site-registry.json`: the kit tests its report,
the reply reader and the panel against it (`site-core.test.ts`,
`site-panel.test.ts`), and the registry tests against the same file.

The app signs in to meetdream.com with the site key. `module-ops.yml` signs
in with its GitHub Actions OIDC token instead, which meetdream.com maps to
this site's key, so no key is copied anywhere.

**Privacy and opt-out.** The founder is told on `/sign-up` (the first account's
sign-up only) and again on `/cms-setup`, right before the seed that triggers
registration (`SiteLicenseNotice`; `/cms-setup` shows it only on a public
domain, since nothing is sent from a local one). The notice says what the
daily check-in shares (the domain, whether the site is production, staging
or development, admins' and editors' emails and which of them are admins,
the kit version and the repository name), that Dream creates accounts for
the site's admins and sends the owner one email to claim theirs, and how to
opt out. It links to [What your site shares with
Dream](#what-your-site-shares-with-dream) below. A test
(`lib/dream/site-license-notice.test.ts`) fails when the report gains a
field the notice doesn't name.

Local and private hosts (localhost, IPs, `.local`, `.test`, …) never
register. Preview deployments never register: a deployment with
`VERCEL_ENV=preview` (set by Vercel) sends neither the registration nor the
daily report, so a preview that shares the production database can't replace
the production site's key. A production `<project>.vercel.app` URL still
registers. Set **`DREAM_TELEMETRY=off`** to turn registration and the daily
check-in off: a site that never registered has no key, so it makes none of
the calls below that need one. It does not undo a registration: a site that
already holds a key keeps using it for updates, modules and connections. The
public module catalog and changelog are read either way; those requests say
nothing about the site. Errors never break the app: they are recorded in the
global's `lastError`.

### What your site shares with Dream

Registration and the daily check-in send one body, `SiteReport`
(`lib/dream/site-core.ts`, a strict zod schema: a test fails if it gains a
key or if any environment variable's value shows up in it). Registration adds
the signed challenge; the check-in sends the site license key as the
`X-Dream-License-Key` header, never in the body.

| Field         | What it is                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `domain`      | This deployment's public host.                                                                                                                         |
| `environment` | `production`, `staging` or `development` (below).                                                                                                      |
| `kitVersion`  | The kit version (root `package.json`).                                                                                                                 |
| `repo`        | The repository as `owner/name`, from Vercel's git metadata, when known.                                                                                |
| `owner`       | `{ email }`: the person with the Owner role (the earliest, if several; else the earliest admin). Sent on every check-in, so a new owner reaches Dream. |
| `staff`       | `{ email, admin }[]`: the other admins and editors (at most 200). `admin` is true for the Owner and Admin roles.                                       |

Nothing else: no environment variable values, keys or secrets, no content,
no member or customer data, no names other than these emails, no module or
connection list.

**Environment.** `DREAM_SITE_KIND` (`production` | `staging` |
`development`, optional) says what the deployment is; set `staging` on a
long-lived staging deployment. Unset, it is `production` when
`VERCEL_ENV=production` or, off Vercel, on a public domain; `development`
otherwise. Previews never report, whatever `DREAM_SITE_KIND` says.

**A staging site on Vercel must be its own Vercel project** (or be hosted
somewhere else). In the production site's project, a custom environment or
a branch domain still runs with `VERCEL_ENV=preview` (Vercel puts a custom
environment's name only in `VERCEL_TARGET_ENV`), so it counts as a preview
and never registers. In its own project the staging site is that project's
production deployment (`VERCEL_ENV=production`); set
`DREAM_SITE_KIND=staging` there.

**Every call that reaches the Dream registry.** Each one sends the server's
IP address (as any web request does) and, once the site is registered, its
license key:

- **Registration** (after the first seed, or **Register** in System → Site
  License): asks for a challenge with the domain, then sends the
  `SiteReport`. The registry then reads `/.well-known/dream-site.json` from
  the domain.
- **Daily check-in:** the `SiteReport`.
- **Modules** (`/admin` → Modules, `pnpm mod add|update`): reads the module
  catalog and this site's entitlements, and downloads the modules installed.
- **Updates** (`/admin` → Updates): reads the available kit and module
  updates, saves the owner's update settings (automatic merge, hold) and
  asks for a short-lived GitHub token for the site's repository.
- **Update workflow** (`module-ops.yml`, GitHub Actions): signs in with the
  workflow's GitHub identity (which gets it a short-lived repository token
  and the owner's update settings) and reports what happened to each update
  pull request (merged, checks failed, conflicts, deploy result).
- **Connect GitHub, Supabase or Vercel** (`connectUrl` in
  `lib/mod/updates-core.ts`): starts the connection with a return URL (and,
  for Supabase, the site's public Supabase URL). Connect Vercel is offered
  only when the registry says it can run it.
- **Projects ↔ GitHub sync:** which repositories to sync, and a token to
  read them.
- **Slack, through Dream's Slack app:** the Slack API calls themselves,
  including message text, are relayed through the registry.
- **Connect with Stripe:** the billing adapter's Stripe API calls
  (customers, payments, subscriptions) are relayed through the registry,
  and Stripe's webhooks come back through it.
- **"What's new"** (the `kit_updates` MCP tool and the Updates page): reads
  the public changelog; it sends nothing about the site.

Sites that use their own Slack app or their own Stripe keys don't relay
those calls through Dream.

## Paid modules (Dream registry)

Paid modules distribute through a Dream module registry
(default `https://www.meetdream.com/api/mod/modules/v1` — the `modules` module
in meet-dream, served as public, rate-limited routes; protocol reference:
meet-dream's `docs/MODULES.md`) instead of a public GitHub repo, addressed as
`dream:<slug>` sources:

```bash
pnpm mod add dream:crm         # latest version compatible with this kit
pnpm mod add dream:feedback    # Canny-style feedback, roadmap and changelog
pnpm mod add dream:crm@1.2.0   # a specific version
pnpm mod update crm            # same refs/mod-base three-way merge as GitHub
pnpm mod status --check        # update + license state per module
```

**Setup**

1. Connect GitHub (Updates): paid modules install through pull requests.
2. Put your meetdream.com plan on this site (meetdream.com → **/a/modules →
   Your sites → Use my plan on this site**). The site's free key then unlocks
   the plan's modules; nothing to paste.
3. On a laptop or in a cloud session, set **`DREAM_TOKEN`** to your license
   key from meetdream.com → Account → Modules to run `pnpm mod add
dream:<slug>` yourself. Never set it in Vercel or GitHub.
4. Optional: `DREAM_REGISTRY_URL` points at a different registry; the
   Modules catalog is `${DREAM_REGISTRY_URL}/catalog?schema=2`.

**How it works.** `mod add dream:<slug>` sends
`POST {registry}/download` (`{ slug, version?, kitVersion, repo }` — the repo
identity comes from `GITHUB_REPOSITORY` or the git origin, so
the registry can enforce per-repo activations), downloads the returned signed
URL **immediately** (it expires in minutes), verifies its `sha256` before
anything touches disk, and then runs the normal zip install path. The lock
records a `{ type: "registry", registry, slug, version, sha256 }` source, so
updates are the same pristine-base three-way merge as GitHub sources — local
edits survive. In the Modules screen's **Install Module** drawer, paid catalog cards show "Included in
\<plan\>" with **Install** when the key is entitled (dispatching
`op: add, source: dream:<slug>` through the same PR pipeline) and
**Get access** (the module's pricing page) when it isn't or no key is set;
installed registry modules show version, update state and license status.

**When the license lapses** (`revoked_key` / `not_entitled`) nothing breaks:
the vendored code keeps running and deploying; `mod status` and the admin page
report "license inactive — updates paused"; the scheduled auto-update skips
the module quietly. Re-activating resumes updates. The other registry error
codes (`invalid_key`, `incompatible_kit`, `no_release`, `activation_limit`,
`registry_not_configured`) map to actionable CLI messages.

**License/trust note.** A registry module is vendored code like any other
install — the trust model below applies unchanged (everything is a PR, path
confinement, full CI); the recorded sha256 pins exactly the bytes the registry
served. Keys and tokens are never committed or logged; in `module-ops.yml`
there is no stored secret at all.

## Trust model (read before installing)

Installing a module = trusting its author like an npm dependency: vendored
code runs server-side with env access and its SQL runs as the privileged
bootstrap role. No sandbox is claimed. The mitigations are review surface and
hygiene: everything is a PR (zip installs included), pre-PR validation
(manifest schema, namespacing, mounts, SQL lint, path confinement,
Payload-plugin flagging, the license gate, pnpm's install-script blocking),
the full CI on every PR, and documented GitHub hardening (branch protection +
fine-grained PAT). With auto-update on, module authors can effectively ship
code to your server gated only by your CI — pinning and review mode are the
brakes.

## Versioning

`KIT_VERSION` (`@acme/config`, = root package.json version, unit-tested)
anchors `kitCompat` ranges, checked at add/update/sync. Module version =
git tag = package.json (module CI enforces it). Incompatible
after a kit upgrade = a warning state, not a kill switch — vendored code keeps
running until updated.

`mod add` and `mod update` take a module's newest **release** tag; release
candidates (`v1.4.0-rc.1`) are for module CI only (below).

## Module CI

A module that lives in its own repo is tested the way an app installs it, so
"passes CI" means "installs and passes in an app on this kit". The steps live
in the kit, not in the module repo:

- **`pnpm mod ci <module-dir|repo-url[#ref]> [--with <slug>=<source>]…`**,
  run from a kit checkout, installs the module through the same code as
  `mod add` (shared package versions aligned to the kit's, kitCompat checked,
  the modules it `requires` installed first, one `pnpm install` + `mod sync`),
  then runs `pnpm typecheck`, the module's own `lint` and `format`, and
  `pnpm test`. With **`--rls`** it then tests the module against a live
  database (below). A required module comes from `--with` (a GitHub url[#ref], a
  local checkout, a zip or `dream:<slug>`), else the kit's
  `tooling/mod/official-modules.json`, else the Dream registry; without a
  `#ref` it is the newest tag, **release candidates included**. Run it
  locally before you push a module:

  ```bash
  cd ~/dream-starter-kit
  pnpm mod ci ../dream-mod-client-portal --with crm=../dream-mod-crm
  ```

  It installs into that checkout's `modules/`; use a clean clone of the kit,
  not your app.

- **RLS tests run in CI (kit 2.15+).** `pnpm mod ci --rls` boots a local
  Supabase in the kit checkout the way the kit's `integration` job does
  (`pnpm dev:setup --profile ci`: `supabase start` applies the kit's and the
  module's migrations to a fresh database), sets `SUPABASE_JWT_SECRET` so
  MCP caller tests (`ctx.asCaller()`) run instead of skipping, then runs
  `pnpm test:rls` scoped to the module's own `tests/rls/**/*.test.ts` plus
  the kit's SECURITY DEFINER guard check and the database advisors
  (advisory, as in an app: `DREAM_ADVISORS_STRICT=0`), and stops the stack.
  A module with migrations but no `tests/rls` still boots, so its migrations
  must apply; one with neither skips the step. It needs Docker and the
  Supabase CLI, and refuses to run while a stack for the checkout's project
  is up (it stops and wipes its own). `module-ci.yml` passes `--rls` on every
  kit in the matrix whose `mod ci` has it, so a failing RLS test fails the
  module's pull request and its release tag; older kits get a notice
  instead. It adds a few minutes per kit (the Supabase images and boot); the
  kits run in parallel.

- **`pnpm mod ci-plan <module-dir>`** lists the kit tags a module is tested
  on: the **oldest release** its kitCompat allows (the lower bound is a tested
  claim) and the **newest version** it allows, release candidates included.
- **The workflow** is the kit's reusable
  `.github/workflows/module-ci.yml`. A module repo's own workflow (what
  `pnpm mod eject` drops in, `tooling/mod/templates/module-ci.yml`) only
  calls it, so each kit release brings module CI up to date with no change in
  the module repo. Pull requests and tags run the `ci-plan` matrix; a nightly
  run tests kit `main` and opens (or comments on) one "Breaks on Dream Starter
  Kit main" issue when it fails, before the kit releases. The issue closes
  itself: the next nightly that passes comments with its run and closes it as
  completed. Kits older than 2.11
  in the matrix (no `mod ci` there) get the equivalent steps inline. Pass
  `secrets.modules-token` (read access) when the module requires private
  modules. The RLS step is on by default (`rls: true`); set `rls: false`
  only while a Supabase outage blocks CI. It installs the Supabase CLI
  version the tested kit pins in its `ci.yml`.
- **Changes that span repos** (a kit change a module needs, or a module
  another one requires): tag a release candidate (`vX.Y.Z-rc.N`) of the
  dependency; module CI picks it up as the newest version. Until then, the
  caller can pass `kit-refs: '["<branch>"]'` and `with: <slug>=<url>#<branch>`,
  and must remove them before merging.
- **The kit tests its official modules.** The kit's CI installs each module
  in `official-modules.json` at its newest tag with `pnpm mod ci` (needs a
  `DREAM_MODULES_TOKEN` secret in the kit repo for private modules), with
  `--rls`, so a kit change that breaks a module's RLS shows up too. It is
  advisory on pull requests and blocks stable kit releases, so a kit change
  that breaks a released module is fixed, or the module released, first.

## Upgrading from extensions

Kit 2.0 renamed extensions to modules. On kit 1.x the folder was
`extensions/`, packages were `@acme/ext-<slug>`, tables `ext_<slug>_*`, and the
CLI `pnpm ext`. A 1.x project upgrades like this (merge the kit as described
in `docs/UPDATING.md`, then deploy).

**Automatic (on the next deploy, or `pnpm db:reset` locally):**

- Each table-owning module ships a migration that renames its `ext_*` tables to
  `mod_*`, together with their constraints, indexes and RLS policies
  (`modules/<slug>/supabase/migrations/*_rename_to_mod_prefix.sql`). Rows,
  grants and foreign keys are kept.
- A Payload migration (`20261117_200000_rename_extensions_to_modules`) renames
  the CMS side: every installed module's `ext-<slug>-*` collections and
  globals become `mod-<slug>-*`, `kit-extensions` becomes `kit-modules`, and
  nav-items' `extension` field becomes `module`. Staff edits to menus, saved admin preferences and document
  locks carry over.
- A new private `module-uploads` bucket replaces `extension-uploads` for admin
  zip uploads. Storage won't let a migration delete buckets, so the old one
  stays; delete it from Studio if you like (it only ever held one-off zips).
- The CLI still finds base snapshots stored under the old `refs/ext-base/*` and
  re-roots them under `modules/`, so `pnpm mod update` and `pnpm mod status`
  keep working for modules installed before the rename.

**By hand (settings that live outside the repo):**

| Before                                                   | After                               | Where                 |
| -------------------------------------------------------- | ----------------------------------- | --------------------- |
| `EXT_OPS_TOKEN`                                          | `MOD_OPS_TOKEN`                     | GitHub repo secret    |
| `EXT_AUTO_UPDATE`, `EXT_AUTO_MERGE`                      | `MOD_AUTO_UPDATE`, `MOD_AUTO_MERGE` | GitHub repo variables |
| `EXT_CATALOG_URL`                                        | `MOD_CATALOG_URL`                   | Vercel / `.env`       |
| `EXT_<SLUG>_*` (and `NEXT_PUBLIC_`/`EXPO_PUBLIC_` forms) | `MOD_<SLUG>_*`                      | Vercel / `.env` / EAS |
| `/admin/extensions`                                      | `/admin/collections/kit-modules`    | bookmarks             |

**Modules you added yourself** (anything not shipped with the kit) need the same
rename before they build again: move the folder to `modules/<slug>`, rename the
package to `@acme/mod-<slug>`, `extension.config.ts` to `module.config.ts` and
`defineExtension` to `defineModule` (likewise the other `Extension`/`Ext` names
from `@acme/mod-kit`), declare tables as `mod_<slug>_*`, add a rename
migration (copy one of the kit's `*_rename_to_mod_prefix.sql` files) and widen
`kitCompat` to include 2.x (for example `">=2.0.0 <3"`), then run
`pnpm mod sync` (sync refuses a module whose `kitCompat` excludes the kit
version). Leave already-synced migrations as they are: the SQL lint
treats a legacy `ext_<slug>_*` name as the module's own `mod_<slug>_*` table.
