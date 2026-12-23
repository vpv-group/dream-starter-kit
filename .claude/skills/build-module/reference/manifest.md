# Manifest reference (`module.config.ts`)

Source of truth: `packages/mod-kit/src/manifest.ts` (zod schema) and
`packages/mod-kit/src/validate.ts` (cross-field rules). `tooling/mod/src/manifests.ts`
adds the package and file checks. `mod sync` and `pnpm test` (the drift test)
both run all of them. "Kit" is the first kit version that reads the field;
older kits ignore it, so set `kitCompat` to at least that version.

## Fields

| Field                                                                       | Default         | Kit             | Notes                                                                                                                       |
| --------------------------------------------------------------------------- | --------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `slug`                                                                      | required        | 2.0             | `^[a-z][a-z0-9-]{1,30}$`; must equal the folder name                                                                        |
| `name`                                                                      | required        | 2.0             | Shown in /admin and menus                                                                                                   |
| `version`                                                                   | required        | 2.0             | Semver; must equal `package.json` `version`                                                                                 |
| `kitCompat`                                                                 | required        | 2.0             | Semver range that must include the running kit                                                                              |
| `description`                                                               | –               | 2.0             | One line, shown in the Modules list                                                                                         |
| `requires`                                                                  | `[]`            | 2.0             | Slugs this module imports or writes to                                                                                      |
| `kind`                                                                      | `"module"`      | 2.21            | `"connector"`: links a service to modules; implied by `adapter`/`adapters`/`settingsTabFor`                                 |
| `replaces`                                                                  | `[]`            | 2.21            | Installed modules `mod add` replaces, keeping their data (table-less only for a connector)                                  |
| `requireVersions`                                                           | `{}`            | 2.11.2          | `{ crm: ">=1.4.0" }`; keys must be in `requires`                                                                            |
| `platforms.web` / `.native`                                                 | `true` / `true` | 2.0             | Turning one off forbids its nav, routes, widgets, slots                                                                     |
| `nav.web[]`                                                                 | `[]`            | 2.0             | `{ title, href, icon?, order=100, audience, children[] }`                                                                   |
| `nav.web[].children[]`                                                      | `[]`            | 2.5             | One level; parent row only toggles the submenu                                                                              |
| `nav.*[].audience`                                                          | `"everyone"`    | 2.5 (`members`) | `everyone`, `staff`, `members` (non-staff)                                                                                  |
| `nav.native[]`                                                              | `[]`            | 2.0             | Flat; each `href` must be a static native screen                                                                            |
| `routes.web[]` / `.native[]`                                                | `[]`            | 2.0             | `{ path, component, area="app", mount?, rsc=false, metadata? }`                                                             |
| `routes.*[].area`                                                           | `"app"`         | 2.0             | `app` (signed-in shell), `public`, `embed` (`/embed/<slug>`)                                                                |
| `routes.*[].mount`                                                          | –               | 2.0             | Absolute web path (`/billing`), or `"index"` on native (home)                                                               |
| `routes.web[].rsc`                                                          | `false`         | 2.0             | Component comes from `./web-server`                                                                                         |
| `routes.web[].metadata`                                                     | –               | 2.0             | Named `Metadata` export of `./web-server`                                                                                   |
| `routes.web[].generateMetadata`                                             | –               | 2.16            | Named `generateMetadata` function of `./web-server` (params-dependent titles)                                               |
| `routes.web[].noFrame`                                                      | `false`         | >2.21.23        | Never framed (`frame-ancestors 'none'`, `X-Frame-Options: DENY`); not on `embed`                                            |
| `routes.base`                                                               | –               | 2.12            | `"portal"` → `/a/portal/…`; `""` → each page at `/a/<path>`                                                                 |
| `routes.moved`                                                              | `{}`            | 2.12            | Old path → new path under `/a`, for redirects                                                                               |
| `widgets.web` / `.native`                                                   | –               | 2.0             | Legacy single dashboard widget (see dashboard-widgets.md)                                                                   |
| `server.routes`                                                             | `false`         | 2.0             | `./server` exports `routes` (signed-in)                                                                                     |
| `server.publicRoutes`                                                       | `false`         | 2.0             | `./server` exports `publicRoutes`                                                                                           |
| `server.mcp`                                                                | `false`         | 2.0             | `./server` exports `mcp`; tools named `<slug>_…`; 2.14: `asCaller`, `authorize`/`visible`, annotations, `@acme/mod-kit/mcp` |
| `server.services`                                                           | `false`         | 2.6             | `./server` exports `services` the host calls                                                                                |
| `server.edgeFunctions`                                                      | `[]`            | 2.0             | Folder names under `supabase/functions/`, prefixed `<slug>-`                                                                |
| `database.tables`                                                           | `[]`            | 2.0             | Every table the module owns                                                                                                 |
| `database.dml`                                                              | `[]`            | 2.0             | Foreign tables it may write (required modules', or `tags`/`user_tags`)                                                      |
| `database.triggersOn`                                                       | `[]`            | 2.0             | Foreign tables it attaches triggers to                                                                                      |
| `cms.collections` / `.globals`                                              | `[]`            | 2.0             | Payload slugs, `mod-<slug>-*`                                                                                               |
| `cms.hasPlugins` / `hasMigrations` / `hasSeed`                              | `false`         | 2.0             | `./payload` exports `plugins` / `migrations` / `seed`                                                                       |
| `cms.hasSettings`                                                           | `false`         | 2.0             | `./payload` exports `settings` (`defineModuleSettings`)                                                                     |
| `cms.settingsTabFor`                                                        | –               | 2.6 (list 2.21) | Adapter: `settings` is a tab on the target's settings; a list → `settingsTabs`, one per target                              |
| `cms.hasCollectionTabs`                                                     | `false`         | 2.6             | `./payload` exports `collectionTabs`                                                                                        |
| `adapter`                                                                   | –               | 2.6             | `{ for, server=false, web?, native? }`                                                                                      |
| `adapters`                                                                  | –               | 2.21            | Connector: `[{ for, server, web?, native? }]`; optional targets; `./server` exports `adapters`                              |
| `slots.web` / `.native`                                                     | `{}`            | 2.6 / 2.11      | `{ "<name>": "<Export>" }`; names kebab-case, optional `surface.` prefix                                                    |
| `access.check`                                                              | –               | 2.0             | `mod_<slug>_*` SQL function, no args, returns boolean                                                                       |
| `access.nav`                                                                | –               | 2.11            | Separate menu-only check                                                                                                    |
| `admin.settingsComponent`                                                   | `false`         | 2.0             | `./admin` exports `AdminSettings`                                                                                           |
| `admin.components`                                                          | `false`         | 2.9             | `./admin` exports `adminComponents`                                                                                         |
| `admin.section`                                                             | `"module"`      | –               | An `ADMIN_SECTIONS` key, or `"module"`                                                                                      |
| `admin.ownsSection`                                                         | `false`         | –               | Settings linked from that section                                                                                           |
| `admin.navBadges` / `attention` / `setupSteps` / `listStats` / `connection` | `false`         | –               | `./admin-server` providers                                                                                                  |
| `admin.connections[]`                                                       | `[]`            | 2.21.9          | `{ id, name, category, required, uses, envVars, settingsPath?, check?, docs? }`; `check` → `./admin-server` `connections`   |
| `admin.home.stats[]`                                                        | `[]`            | –               | `{ id, label, audience="admin", home=true }`                                                                                |
| `admin.home.card`                                                           | `false`         | –               | `./admin-server` exports `homeCard`                                                                                         |
| `admin.assistant`                                                           | –               | –               | `{ component, composer?, label="Assistant" }`; one per site                                                                 |
| `native.plugin`                                                             | `false`         | 2.0             | Needs `app.plugin.js` and an `"./app.plugin.js"` export                                                                     |
| `env.hasServer` / `hasClient`                                               | `false`         | 2.0             | Needs `src/env.ts` exporting `server` / `client` zod shapes                                                                 |

"–" means the version isn't recorded here; check the field's comment in
`manifest.ts` or the kit's git history before relying on it with an old
`kitCompat`.

## Rules checked on every sync

Package and files (`tooling/mod/src/manifests.ts`):

- `module.config.ts` exists; `slug` equals the folder name.
- `package.json` `name` is `@acme/mod-<slug>` and its `version` equals the manifest's.
- `kitCompat` includes the current kit version.
- `env.*` needs `src/env.ts` (that exact path); keys start with `MOD_<SLUG_SNAKE>_`;
  a flag set with an empty shape is an error.
- `native.plugin` needs `app.plugin.js` and the `"./app.plugin.js"` export.
- `expo-*` dependencies match the app's Expo SDK major; a dependency the app
  also has must overlap the app's range (`mod` rewrites it to the app's).
- Payload migrations are found only when named `YYYYMMDD_HHMMSS_*.ts`.
- `requireVersions` are met by the installed modules.

One module (`validateManifest`):

- Tables `mod_<snake>` / `mod_<snake>_*`; CMS slugs `mod-<slug>` / `mod-<slug>-*`.
- `hasSettings` and `settingsTabFor` are exclusive; `adapter.for` and
  `requireVersions` keys must be in `requires`; `settingsTabFor` targets
  must be in `requires` or `adapters[].for`.
- `adapter` and `adapters` are exclusive. `adapters[].for` need NOT be in
  `requires` (optional targets: registries skip absent ones), unique, not
  the module itself.
- Each adapter entry declares at least one of `server`, `web`, `native`,
  each on an enabled platform.
- `replaces` doesn't include the module itself or anything it `requires`.
- `ownsSection` needs a real section and `cms.hasSettings`.
- `assistant` needs `admin.components`; `home.stats` ids are unique.
- Edge functions are prefixed `<slug>-`; `triggersOn` lists core hook-points or `mod_*` tables.
- `access.check` / `access.nav` are `mod_<snake>_*`.
- Web nav hrefs (children included) are unique.
- Nav, routes, widgets and slots only on enabled platforms.
- `base: ""`: every route has a plain first segment, not the slug. `moved`
  needs `base` and paths without leading or trailing `/`.
- Web `mount`: starts with `/`, not reserved, not under `/a/`; `/embed` only
  for `area: "embed"`, under `/embed/<slug>`. Native `mount` can only be `"index"`.
- `noFrame` can't be set on an `area: "embed"` route.

All modules together (`validateManifestSet`):

- Unique slugs; no two modules claim the same table, CMS slug, `/a/<segment>`,
  mount, edge function, slot name or the admin assistant.
- Every required module is installed (connector targets aren't checked);
  `dml` and `triggersOn` tables belong to a required module (or the core
  whitelist).
- A module and a module it `replaces` are not both installed.

SQL (`lintModuleSql`, every migration and `drop.sql`):

- No `auth.*` except `auth.uid()` / `auth.jwt()` / `auth.role()`; no `storage.*`;
  no role or user DDL; no `GRANT` / `REVOKE`.
- DDL only on the module's own tables; DML on its own tables plus `dml`.
- Triggers on foreign tables are listed in `triggersOn` and named `mod_<snake>_*`.

## Not checked (check yourself)

- `package.json` `exports` has every entry the flags imply.
- The host imports modules only through generated files (no lint rule).
- Definer functions in installed modules guard their caller
  (`definer-guards.test.ts` only warns for them).

## Open product decisions

- **Module seed on install (#293):** seed steps today only run inside the
  founder's first CMS seed. After setup, `pnpm mod add` never seeds. Decide:
  (1) when to run seed (install vs enable), (2) how to track
  `mod_seed_runs`, (3) how sample rows are marked and cleared, (4) shared
  sample profiles that cannot sign in, (5) whether new members/workspaces
  get `onFirstVisit` / `onWorkspaceCreated` starter data. Ping @vincentpv2.
