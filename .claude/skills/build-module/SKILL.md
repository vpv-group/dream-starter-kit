---
name: build-module
description: Build, extend or review a Dream Starter Kit module (modules/<slug>, module.config.ts, pnpm mod create/sync). Use when adding a feature to the app, changing a module's tables, pages, menus, API routes, settings, notifications, dashboard widgets or connectors, writing an adapter for another module, or deciding between a module and a Payload collection.
---

# Build a module

A module is a vendored workspace package in `modules/<slug>/` with a typed
manifest (`module.config.ts`). The host app never imports it directly:
`pnpm mod sync` writes generated registries, route stubs and migrations, and
the app reads those. Everything below follows from that.

Read alongside this skill:

- `reference/manifest.md`: every manifest field, its default, the kit version
  that added it, and the validator rules (including the ones only in code).
- `reference/seams.md`: which module to copy for each part (slots, adapters,
  access checks, base paths, MCP tools, admin parts…).
- `reference/catalog.md`: every bundled and Dream-registry module and what
  each one offers other modules. Check it before building something that may
  already exist.
- `reference/dashboard-widgets.md`: widgets for `/a` and the `/admin` Home.
- `reference/module-skill-template/`: the skill every module ships.
- An installed module's own skill: `modules/<slug>/.claude/skills/<slug>/`.
  Load it before changing that module.
- `docs/MODULES.md` is the full reference; this skill is the route through it.

## 1. Decide what you're building

| Need                                                                                            | Build                                                                              |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Content or member engagement staff edit in /admin (articles, events, comments)                  | A Payload collection, not a module (CLAUDE.md → How to add a Payload content type) |
| A feature with its own data, pages, menus or settings that a site can add or remove             | A module                                                                           |
| A link to another company's service for an existing module (Stripe for billing, Slack for chat) | An adapter module: `<target>-adapter-<service>` (seams.md → Adapters)              |
| A link to a service that several modules use (Slack for Projects and AI Chat)                   | A connector: slug `<tool>`, repo `dream-con-<tool>`, `kind: "connector"`, `adapters` |
| A change to an installed module                                                                 | Edit `modules/<slug>` in place; `mod update` merges upstream over your edits       |

## 2. Scaffold

```bash
pnpm mod create <slug>     # refuses an existing folder or an invalid slug
```

It writes a working module: one own-row table with RLS, a validator and
react-query hooks, a web page and widget, a native screen and widget, a
`GET /ping` route, a Payload settings screen, a unit test, and the module's
skill folder. Then:

```bash
pnpm db:reset && pnpm db:gen-types    # apply the new migration, type it
```

Set these first in `module.config.ts`: `name`, `description`, `kitCompat`
(the lowest kit you test on), `requires`, `platforms`, `database.tables`.

## 3. Data (Supabase)

- Tables are `mod_<slug_snake>` or `mod_<slug_snake>_*`, listed in
  `database.tables`. RLS on every table, policies on `(select auth.uid())`.
  Add a restrictive policy that blocks anonymous users unless anonymous
  visitors really own rows (then register `kit_register_anon_data`).
- Migrations are `supabase/migrations/NNN_name.sql` with local sequence
  numbers. Never edit one that has shipped (sync pins its hash); add a new one.
  Keep each compatible with the previous release (expand first, contract later
  with `-- dream:contract <why>`).
- Module SQL can't `GRANT`/`REVOKE` or touch `auth.*`/`storage.*`. A function
  for the server or cron checks its caller itself:
  `if coalesce((select auth.role()), '') in ('authenticated','anon') then raise exception … using errcode = '42501'`.
- Reacting to core rows: `database.triggersOn` (organizations, memberships,
  invitations, profiles, auth_events, or a required module's tables);
  triggers named `mod_<slug>_*`, `security definer`, never blocking the write.
- Writing another module's tables: `requires` it and list them in
  `database.dml`.
- Schedules: `kit_register_app_schedule('<job>', '<cron>', '/api/mod/<slug>/cron/…')`
  plus a public route that checks `isCronRequest`.
- Data that grows: `kit_register_retention` + a purge function registered with
  `kit_register_housekeeping` (batch ≤10k rows).
- `supabase/drop.sql` undoes everything: tables, functions, schedules,
  housekeeping, notification categories (`mod_notifications_unregister_module`).

## 4. Code: the entry split

| Entry                  | For                                                    | Rule                                                  |
| ---------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| `.` (`src/index.ts`)   | validators + hooks, shared by web and native           | React-Native-safe: zod, react-query, `@acme/api` only |
| `./web`                | client components: pages, widgets, slots               | client-safe; the client registry imports it           |
| `./web-server`         | Server Component pages (`rsc: true`)                   | Payload Local API allowed                             |
| `./native`             | Expo screens and widgets                               | the only module code Metro sees, plus `.`             |
| `./server`             | `routes`, `publicRoutes`, `mcp`, `services`, `adapter(s)` | first line `import "server-only"`                     |
| `./payload`            | collections, globals, settings, migrations, seed       | never reachable from clients                          |
| `./admin`              | client components inside /admin                        | Payload's components only, no `@acme/ui`              |
| `./admin-server`       | Home stats/card, alerts, setup steps, badges           | server-only data providers                            |
| `./env` (`src/env.ts`) | `server`/`client` zod shapes, keys `MOD_<SLUG>_*`      | needed when `env.*` is set                            |

Every flag in the manifest needs its entry in `package.json` `exports`
(nothing checks this; typecheck of the generated registries fails instead).

- **Pages:** `routes.web[]` / `routes.native[]` mount at `/a/<slug>/<path>`;
  `routes.base` and `mount` change that (seams.md). Dynamic segments use
  `[id]`. A native screen at `foo/index` is served at `/a/foo`.
- **Menus:** `nav.web[]` (with `children` for a submenu) and `nav.native[]`
  are defaults; staff own the menu afterwards. Every native `href` must be a
  static native screen the module ships (sync warns otherwise).
- **API:** `./server` exports `routes` (signed-in) and `publicRoutes`
  (anonymous, webhooks, cron), keyed `"METHOD /path"` (wildcards end in `/*`).
  The dispatcher at `/api/mod/<slug>/…` authenticates and rate-limits; never
  add auth code per route. Staff-only routes check `is_staff` themselves.
- **Who may use it:** `access.check: "mod_<slug>_access_ok"` gates menus and
  pages; RLS must enforce the same rule on the data.
- **Other modules:** import their package exports (`notify()` from
  `@acme/mod-notifications/server`) after adding them to `requires`. Never
  import host code; use slots, host components and host services.

## 5. Settings and admin

- Settings staff edit: `./payload` exports `settings = defineModuleSettings(...)`
  and `cms.hasSettings: true`; read with `getModuleSettings(payload, settings)`.
- Settings that live in the module's own tables: `admin.settingsComponent`
  and an `AdminSettings` component in `./admin`.
- Secrets never go in settings: they go in `./env` (zod) and `.env.example`.
- /admin Home, alerts and setup steps: `./admin-server` providers
  (`admin.home`, `attention`, `setupSteps`, `navBadges`).

## 6. Notifications

Register each category in a migration, then emit:

```sql
select public.mod_notifications_register_category(
  '<slug>.<thing>', '<slug>', 'Label', 'Description.', 'everyone', '{in_app,push}', false);
```

Emit with `notify()` (TypeScript, `@acme/mod-notifications/server`) or
`mod_notifications_emit(...)` (SQL triggers). Add `requires: ["notifications"]`.

## 7. Dashboard widgets

See `reference/dashboard-widgets.md`.

## 8. Tests

- `tests/*.test.ts`: unit tests, run by `pnpm test` (no database).
- `tests/rls/*.test.ts`: RLS cases against the live database, run by
  `pnpm test:rls`, using `@acme/rls-tests/helpers`. Exclude `tests/rls/**`
  from the module's own vitest config. Cover: own rows only, other users
  denied, anonymous denied, staff paths. A module in its own repo gets them
  run in CI: `module-ci.yml` runs `pnpm mod ci --rls`, which boots Supabase
  with the module's migrations, sets `SUPABASE_JWT_SECRET` (MCP caller tests
  run) and fails the PR or release tag when one fails.
- `e2e/*.spec.ts`: Playwright, run by `pnpm test:e2e`.
- Server code imported by tests needs a `server-only` stub alias in
  `vitest.config.ts` (billing has one).

## 9. The module's skill

Copy `reference/module-skill-template/` to
`modules/<slug>/.claude/skills/<slug>/` (mod create does), fill it in, then
`pnpm mod docs <slug>` writes `reference/facts.generated.md`. Update the skill
whenever you change what it describes; the facts file fails `pnpm test` when
stale.

## Done when

```bash
pnpm mod sync            # no warnings, no diff left to commit
pnpm mod docs --check
pnpm typecheck && pnpm lint && pnpm test
pnpm db:reset && pnpm test:rls   # schema or RLS changed
pnpm db:advisors                 # a migration changed
pnpm -F @acme/expo smoke:export  # native code changed
pnpm mod ci modules/<slug>       # a module with its own repo
# (CI adds --rls: needs Docker and no running stack, so run that in CI or a
# clean kit clone)
```

Commit the generated files with the change. Bump the module's version in both
`module.config.ts` and `package.json` (they must match).
