import { z } from "zod/v4";

import { ADMIN_SECTION_KEYS } from "./admin-sections";

/**
 * Module manifest — the typed contract between a module and the host
 * (see docs/MODULES-PLAN.md §1.4). The manifest is consumed ONLY by codegen
 * (`pnpm mod sync` loads `modules/<slug>/module.config.ts` at sync time);
 * client bundles never import it — sync bakes nav/routes/widgets into the
 * generated registries as literals.
 */

/** Module slug rule: 2–31 chars, lowercase, starts with a letter. */
export const SLUG_RE = /^[a-z][a-z0-9-]{1,30}$/;

/** Plain semver version (manifest version = git tag = package.json version). */
export const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

const navLeafSchema = z.object({
  title: z.string().min(1),
  href: z.string().startsWith("/"),
  /** Icon name resolved through the generated icon map (graceful fallback). */
  icon: z.string().min(1).optional(),
  /** Menu sort order — lower first. Core entries use 10, 20, 30, … */
  order: z.number().int().default(100),
  /**
   * Who sees the entry by default: everyone signed in, only staff
   * (`profiles.is_staff`), or only non-staff ("members" — e.g. a client
   * portal's own pages). Seeded into the nav item's `audience` once; staff
   * own it in /admin → Navigation afterwards. "members" needs kit ≥ 2.5.
   */
  audience: z.enum(["everyone", "staff", "members"]).default("everyone"),
});

const navEntrySchema = navLeafSchema.extend({
  /**
   * Web only: entries listed under this one as a collapsible submenu (one
   * level deep). The parent row then only opens and closes the submenu.
   * Each child becomes its own nav item, which staff can rename, reorder,
   * move or turn off. Ignored on native. Needs kit ≥ 2.5.
   */
  children: z.array(navLeafSchema).default([]),
});

const routeEntrySchema = z.object({
  /** Route path relative to the mount, Expo/Next dynamic-segment syntax. "" = index. */
  path: z.string(),
  /** Named export from the `./web` (or `./native`) entry to mount. */
  component: z.string().min(1),
  /**
   * Web layout group for the generated stub: authed shell (default), public
   * site chrome, or `embed` — a bare page meant for an iframe on another
   * site (no header/footer/shell, its own localStorage session). Embed pages
   * mount under /embed/<slug> and may only be framed by the origins in
   * `kit_embed_origins` for that module (proxy.ts sets frame-ancestors).
   */
  area: z.enum(["app", "public", "embed"]).default("app"),
  /**
   * Absolute mount override instead of /a/<slug>/<path> (e.g. billing claims
   * "/billing", dashboard claims "/a"). Validated against the reserved core
   * list and cross-module collisions. On native, "index" mounts the home
   * screen.
   */
  mount: z.string().optional(),
  /**
   * Web only: the component is a Server Component living in the module's
   * `./web-server` entry (may use the Payload Local API / node modules).
   * `./web` must stay CLIENT-safe — the client registry imports it for
   * widgets, so server imports there would leak into client chunks.
   */
  rsc: z.boolean().default(false),
  /**
   * Web rsc pages: a named `Metadata` export from `./web-server` the page
   * stub re-exports as `metadata` (title, robots …).
   */
  metadata: z.string().min(1).optional(),
});

export const moduleManifestSchema = z.object({
  slug: z.string().regex(SLUG_RE, "slug must match ^[a-z][a-z0-9-]{1,30}$"),
  name: z.string().min(1),
  version: z.string().regex(SEMVER_RE, "version must be plain semver"),
  /** Semver range of kit versions this module supports (e.g. ">=2.0.0 <3"). */
  kitCompat: z.string().min(1),
  description: z.string().optional(),
  /** Slugs of modules this one depends on (service imports + DML access). */
  requires: z.array(z.string().regex(SLUG_RE)).default([]),
  /**
   * The versions of required modules this release needs (kit ≥ 2.11.2), e.g.
   * `{ crm: ">=1.4.0" }` when it uses a column crm 1.4 added. Each key must
   * be in `requires`. `mod add`/`update`/`sync` refuse an install whose
   * required module is older, naming the update to run first, and the
   * Updates bar updates required modules first. Older kits ignore the field.
   */
  requireVersions: z
    .record(z.string().regex(SLUG_RE), z.string().min(1))
    .default({}),
  platforms: z
    .object({
      web: z.boolean().default(true),
      native: z.boolean().default(true),
    })
    .prefault({}),
  /** Nav DEFAULTS — seeded into the CMS-driven menu on install, staff-editable after. */
  nav: z
    .object({
      web: z.array(navEntrySchema).default([]),
      // Native menus are flat (tab bar + More), so no `children` there.
      native: z.array(navLeafSchema).default([]),
    })
    .prefault({}),
  routes: z
    .object({
      /**
       * Where the module's pages mount (web and native), instead of
       * /a/<slug>. Only the URL changes: tables, settings and
       * /api/mod/<slug> keep the slug. Routes with a `mount` ignore it.
       *
       * - A segment, e.g. "portal": pages at /a/portal/<path>.
       * - "" (empty): each page at /a/<path>, so a module can have several
       *   top-level pages (/a/tickets, /a/quotes…). Every route then needs a
       *   path, and each path's first segment is claimed like a slug.
       *
       * Sync redirects the old /a/<slug>/… paths (path and query kept), so
       * links already sent in emails and notifications keep working: to the
       * same path under the new base, or as `moved` says.
       * Needs kit ≥ 2.12; older kits ignore it and mount at /a/<slug>.
       */
      base: z
        .string()
        .regex(
          /^$|^[a-z][a-z0-9-]{1,30}$/,
          'routes.base must be "" or match ^[a-z][a-z0-9-]{1,30}$',
        )
        .optional(),
      /**
       * With `base`: old paths under /a/<slug> that now live elsewhere, as
       * { "<old path>": "<new path under /a>" }, e.g.
       * { "": "portal", "staff": "inbox" }. A key matches that path and the
       * paths below it ("" only the bare /a/<slug>); the longest match wins.
       * Anything else redirects to the same path under the base.
       */
      moved: z.record(z.string(), z.string()).default({}),
      web: z.array(routeEntrySchema).default([]),
      native: z.array(routeEntrySchema).default([]),
    })
    .prefault({}),
  /** Optional dashboard widget — export names from ./web and ./native. */
  widgets: z
    .object({
      web: z.string().min(1).optional(),
      native: z.string().min(1).optional(),
    })
    .prefault({}),
  server: z
    .object({
      /** `./server` exports `routes: ModRouteTable`, served at /api/mod/<slug>/…. */
      routes: z.boolean().default(false),
      /**
       * `./server` also exports `publicRoutes: ModPublicRouteTable` — served
       * WITHOUT requiring a session (still rate-limited + enablement-gated).
       * Only for genuinely anonymous flows (e.g. guest checkout).
       */
      publicRoutes: z.boolean().default(false),
      /**
       * `./server` also exports `mcp: ModMcpExtension` — tools (and Payload
       * collections) added to the remote MCP server at /mcp while the module
       * is enabled. Tool names must start with `<slug>_` (dashes → `_`).
       */
      mcp: z.boolean().default(false),
      /** Edge function directory names — must be prefixed `<slug>-`. */
      edgeFunctions: z.array(z.string().min(1)).default([]),
      /**
       * `./server` also exports `services` — a plain object of functions the
       * HOST calls through the generated `modServices[slug]` (e.g. billing's
       * `getViewerEntitlement`, `onAccountDelete`, `onUserMerge`). The host
       * never imports a module directly; this is its typed seam. Needs kit ≥ 2.6.
       */
      services: z.boolean().default(false),
    })
    .prefault({}),
  database: z
    .object({
      /** Every public-schema table the module owns — must be `mod_<slug>_*`. */
      tables: z.array(z.string().min(1)).default([]),
      /**
       * Tables owned elsewhere this module may DML (never DDL): tables of
       * modules it `requires` (e.g. reminders → mod_notifications) or the
       * core DML whitelist (e.g. billing → tags/user_tags). Validated by sync.
       */
      dml: z.array(z.string().min(1)).default([]),
      /**
       * Foreign tables this module attaches `mod_<slug>_*` triggers to:
       * core hook-points (organizations, memberships, invitations, profiles,
       * auth_events) or tables of modules it `requires`.
       */
      triggersOn: z.array(z.string().min(1)).default([]),
    })
    .prefault({}),
  cms: z
    .object({
      /** Payload collection slugs (from ./payload `collections`) — `mod-<slug>-*`. */
      collections: z.array(z.string().min(1)).default([]),
      /** Payload global slugs (from ./payload `globals`) — `mod-<slug>-*`. */
      globals: z.array(z.string().min(1)).default([]),
      hasPlugins: z.boolean().default(false),
      hasMigrations: z.boolean().default(false),
      hasSeed: z.boolean().default(false),
      /** `./payload` exports `settings` (an admin settings screen). */
      hasSettings: z.boolean().default(false),
      /**
       * `./payload` exports `settings` as an adapter contribution
       * (`defineAdapterSettings`) merged as a TAB into the named target
       * module's settings global instead of owning its own. Mutually
       * exclusive with `hasSettings`. The target must be a `requires` dep.
       */
      settingsTabFor: z.string().min(1).optional(),
      /**
       * `./payload` exports `collectionTabs` (`defineAdapterCollectionTab`):
       * unnamed tabs merged into another collection — one of the module named
       * by `settingsTabFor` (Stripe ids on billing's Plans), or one of the
       * kit's own with `target: "core"` (billing's Subscriptions tab on
       * Users). Unnamed tabs keep their fields at the document root, so DB
       * columns don't move.
       */
      hasCollectionTabs: z.boolean().default(false),
    })
    .prefault({}),
  /**
   * Provider adapter: this module plugs into another module's extension
   * point (e.g. `billing-adapter-stripe` → `billing`). The target calls OUT
   * to its adapters through `getModAdapters(target)` (server) and
   * `useModAdapters(target)` (client), which the generated registries fill —
   * the target never imports its adapters. `for` must be in `requires`.
   * Needs kit ≥ 2.6.
   */
  adapter: z
    .object({
      for: z.string().regex(SLUG_RE),
      /** `./server` exports `adapter` (the target's server contract). */
      server: z.boolean().default(false),
      /** Named export from `./web` implementing the target's web contract. */
      web: z.string().min(1).optional(),
      /** Named export from `./native` implementing the target's native contract. */
      native: z.string().min(1).optional(),
    })
    .optional(),
  /**
   * UI slots the HOST (or another module) renders with `<ModSlot name>`,
   * keyed by slot name → named export: `web` from `./web` (generated
   * `modSlots`, kit ≥ 2.6), `native` from `./native` (generated
   * `modNativeSlots`, kit ≥ 2.11). Lets one surface show another module's
   * UI (billing's `premium-content` around premium post bodies; Projects
   * inside the client portal as `client-portal.projects`) without importing
   * it; an absent slot renders its fallback. Names may use a dotted prefix
   * naming the surface (`client-portal.projects`).
   */
  slots: z
    .object({
      web: z
        .record(
          z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)?$/),
          z.string().min(1),
        )
        .default({}),
      native: z
        .record(
          z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)?$/),
          z.string().min(1),
        )
        .default({}),
    })
    .prefault({}),
  /**
   * Runtime access gate. `check` names a `mod_<slug>_*` SQL function (no
   * args, returns boolean, callable by `authenticated`) that says whether the
   * CURRENT user may use the module. When false the module's menu entries are
   * hidden (web + native) and its web pages redirect to /a. Data access must
   * still be enforced by the module's own RLS — this gate is the UX layer.
   */
  access: z
    .object({
      check: z.string().min(1).optional(),
      /**
       * Kit ≥ 2.11: a `mod_<slug>_*` function deciding only whether the
       * module's MENU entries show (web + native), when that differs from
       * `check`. Its pages and screens stay reachable through `check`. E.g.
       * Projects hides its own menu entry from clients while the client
       * portal hosts it, but its task links keep working.
       */
      nav: z.string().min(1).optional(),
    })
    .prefault({}),
  admin: z
    .object({
      /**
       * `./admin` exports a client `AdminSettings` component, rendered on the
       * module's page in /admin (Modules → <module>). For settings that live
       * in the module's own tables rather than Payload fields.
       */
      settingsComponent: z.boolean().default(false),
      /**
       * `./admin` exports `adminComponents`: named client components the
       * module's own collections place in /admin with
       * `modAdminComponent(slug, name)` from `@acme/mod-kit/payload` (a
       * custom Save button, ⋯ menu items, a side-panel field). The host
       * renders them through one wrapper, so Payload's import map never
       * changes when modules come and go.
       */
      components: z.boolean().default(false),
      /**
       * Where the module's collections go in the /admin sidebar: one of the
       * kit's sections (`ADMIN_SECTIONS`), or `"module"` (the default) for a
       * group of its own, named after the module, in the "Modules" zone. A
       * collection may still place itself with `inSection()` / `childOf()`.
       */
      section: z
        .union([z.enum(ADMIN_SECTION_KEYS), z.literal("module")])
        .default("module"),
      /**
       * The module owns its section: its settings page is linked there as
       * "<Name> Settings" (billing → Commerce). Needs a section and settings.
       */
      ownsSection: z.boolean().default(false),
      /**
       * `./admin-server` (server-only) exports `navBadges`: counts shown as
       * pills on the module's sidebar links. See `@acme/mod-kit/admin`.
       */
      navBadges: z.boolean().default(false),
      /**
       * `./admin-server` exports `attention`: what needs a person right now
       * (Home → Needs Attention, the Alerts bell and page).
       */
      attention: z.boolean().default(false),
      /** `./admin-server` exports `setupSteps` (Home → Finish Setting Up). */
      setupSteps: z.boolean().default(false),
      /**
       * `./admin-server` exports `listStats`: a row of numbers above one of
       * the module's lists (Subscriptions: Active, Trialing, Past Due).
       */
      listStats: z.boolean().default(false),
      /**
       * A connector's `./admin-server` exports `connection`: whether it
       * reaches its service (Settings › Connections).
       */
      connection: z.boolean().default(false),
      /**
       * The module's widgets on the admin Home. The kit draws them (Payload
       * components only); the module supplies the numbers from
       * `./admin-server`.
       */
      home: z
        .object({
          /**
           * Number tiles. `./admin-server` exports `homeStats`, returning a
           * value for each `id`. The widget's slug is `<module>-<id>`.
           */
          stats: z
            .array(
              z.object({
                id: z
                  .string()
                  .regex(/^[a-z][a-z0-9-]*$/, "kebab-case, e.g. subscriptions"),
                /** The tile's heading, Title Case: "Active Subscriptions". */
                label: z.string().min(1),
                /** Who gets it by default: admins, or all staff. */
                audience: z.enum(["admin", "staff"]).default("admin"),
                /**
                 * In the default Home layout. `false` keeps the tile to the
                 * module's own page and Home's Add Widget list.
                 */
                home: z.boolean().default(true),
              }),
            )
            .default([]),
          /**
           * A card about the module (`./admin-server` exports `homeCard`).
           * The widget's slug is `module-<module>`.
           */
          card: z.boolean().default(false),
        })
        .prefault({}),
      /**
       * The admin assistant (one per site): a panel docked to the right of
       * /admin, opened from the header (⌘/Ctrl + I) and from a composer on
       * Home. The kit draws the dock and its open/expand state; the module's
       * `./admin` parts (needs `components`) draw what's inside.
       * docs/MODULES.md → Admin assistant.
       */
      assistant: z
        .object({
          /** The panel's contents: a part getting `AdminAssistantProps`. */
          component: z.string().min(1),
          /** The Home composer under the greeting (optional). */
          composer: z.string().min(1).optional(),
          /** The header button's label, Title Case: "Assistant". */
          label: z.string().min(1).default("Assistant"),
        })
        .optional(),
    })
    .prefault({}),
  /**
   * Native (Expo) packages: a module lists the `expo-*` / `react-native-*`
   * packages it needs in its own package.json `dependencies`. Expo's
   * autolinking follows dependencies recursively, so they're compiled into
   * the app; sync records them in apps/expo/src/mod/native.generated.json
   * and says when an install needs a new native build. Set `plugin: true`
   * when the module ships a config plugin (`app.plugin.js` at the package
   * root, exported as "./app.plugin.js") — e.g. to add iOS usage strings or
   * Android permissions; sync adds it to the app's `plugins`.
   */
  native: z
    .object({
      plugin: z.boolean().default(false),
    })
    .prefault({}),
  env: z
    .object({
      /** `./env` exports a `server` zod shape (vars named MOD_<SLUG>_*). */
      hasServer: z.boolean().default(false),
      /** `./env` exports a `client` zod shape (NEXT_PUBLIC_MOD_* / EXPO_PUBLIC_MOD_*). */
      hasClient: z.boolean().default(false),
    })
    .prefault({}),
});

export type ModuleManifestInput = z.input<typeof moduleManifestSchema>;
export type ModuleManifest = z.output<typeof moduleManifestSchema>;
export type ModNavEntry = ModuleManifest["nav"]["web"][number];
export type ModRouteEntry = ModuleManifest["routes"]["web"][number];

/**
 * Define a module manifest (the default export of
 * `modules/<slug>/module.config.ts`). Parses eagerly so a malformed
 * manifest fails at sync time with a precise zod error.
 */
export function defineModule(manifest: ModuleManifestInput): ModuleManifest {
  return moduleManifestSchema.parse(manifest);
}
