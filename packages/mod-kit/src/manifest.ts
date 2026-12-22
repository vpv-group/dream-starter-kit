import { z } from "zod/v4";

import { ADMIN_SECTION_KEYS } from "./admin-sections";
import { CONNECTION_CATEGORY_KEYS } from "./connections";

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
   * portal's own pages); "partners" (Partner users only) and
   * "staff_partners" (staff and partners, e.g. pages partners work on their
   * assigned records) need kit ≥ 2.16 (docs/ROLES.md). Seeded into the nav
   * item's `audience` once; staff own it in /admin → Navigation afterwards.
   * "members" needs kit ≥ 2.5.
   */
  audience: z
    .enum(["everyone", "staff", "members", "partners", "staff_partners"])
    .default("everyone"),
  /**
   * Web sidebar, kit ≥ 2.21.4: a `mod_<slug>_*` SQL function (no args,
   * returns boolean) that must pass for this entry to show, on top of its
   * audience and the module's access check. For entries that only make
   * sense while a feature is on (e.g. the CRM's Partners item while
   * Partners is enabled). Not stored in the CMS: staff can't edit it.
   * Older kits ignore it and show the entry.
   */
  check: z.string().min(1).optional(),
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
  /**
   * Web rsc pages: a named `generateMetadata` function from `./web-server`
   * the page stub re-exports as `generateMetadata`, for titles that depend on
   * the route params (a detail page). Kits before 2.16 ignore it.
   */
  generateMetadata: z.string().min(1).optional(),
  /**
   * Web only: this page must never be shown inside a frame on any site,
   * this one included (`Content-Security-Policy: frame-ancestors 'none'`
   * and `X-Frame-Options: DENY`, set by proxy.ts). For pages where a click
   * grants something: an approval or consent screen, accepting an invite,
   * confirming a payment. Not allowed on `area: "embed"` pages, which exist
   * to be framed. Older kits ignore it.
   */
  noFrame: z.boolean().default(false),
});

/** Web routes: an embed page exists to be framed, so it can't be `noFrame`. */
const webRouteEntrySchema = routeEntrySchema.refine(
  (r) => !(r.noFrame && r.area === "embed"),
  {
    message:
      'noFrame can\'t be set on an area: "embed" page (embed pages are meant to be framed)',
    path: ["noFrame"],
  },
);

/** Dashboard widget sizes: columns x rows of the /a grid. */
export const WIDGET_SIZES = ["1x1", "2x1", "2x2"] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];
const widgetSizeSchema = z.enum(WIDGET_SIZES);

/** Payload's dashboard widths (the /admin Home sizes widgets by width only). */
export const ADMIN_WIDGET_WIDTHS = [
  "x-small",
  "small",
  "medium",
  "large",
  "x-large",
  "full",
] as const;
export type AdminWidgetWidth = (typeof ADMIN_WIDGET_WIDTHS)[number];
const adminWidthSchema = z.enum(ADMIN_WIDGET_WIDTHS);

const widgetIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, "kebab-case, e.g. upcoming");

/** Whether a widget is in the default layout, and where. */
const widgetDefaultSchema = z
  .union([z.object({ order: z.number().int().default(100) }), z.literal(false)])
  .default({ order: 100 });

const memberWidgetSchema = z.object({
  /** Unique within the module; the layout stores it as `<slug>:<id>`. */
  id: widgetIdSchema,
  /** Shown in the Add widget list and as the widget's label, Title Case. */
  title: z.string().min(1),
  /** One line for the Add widget list. */
  description: z.string().optional(),
  /** Named export of `./web` (gets `ModWidgetProps`). */
  web: z.string().min(1).optional(),
  /** Named export of `./native`. */
  native: z.string().min(1).optional(),
  /** The sizes it can be shown at: columns x rows of the grid. */
  sizes: z.array(widgetSizeSchema).min(1).default(["1x1"]),
  /** Its size in the default layout; the first of `sizes` when unset. */
  defaultSize: widgetSizeSchema.optional(),
  /** Who may add it: everyone signed in, staff only, or non-staff only. */
  audience: z
    .enum(["everyone", "staff", "members", "partners", "staff_partners"])
    .default("everyone"),
  /** In the default layout at `order` (lower first), or `false`: Add widget only. */
  default: widgetDefaultSchema,
});

const adminWidgetSchema = z.object({
  /** Unique within the module; the Payload widget slug is `<slug>-<id>`. */
  id: widgetIdSchema,
  /** The widget's heading and its name in Add Widget, Title Case. */
  title: z.string().min(1),
  description: z.string().optional(),
  /** Named export of `./admin` (a client component, Payload components only). */
  component: z.string().min(1),
  /** Payload widths: its default, and the range people can resize it to. */
  width: z
    .object({
      default: adminWidthSchema.default("small"),
      min: adminWidthSchema.optional(),
      max: adminWidthSchema.optional(),
    })
    .prefault({}),
  /** Who gets it: admins only, or all staff. */
  audience: z.enum(["admin", "staff"]).default("staff"),
  default: widgetDefaultSchema,
});

const adapterEntrySchema = z.object({
  for: z.string().regex(SLUG_RE),
  /** `./server` exports `adapter` (the target's server contract). */
  server: z.boolean().default(false),
  /** Named export from `./web` implementing the target's web contract. */
  web: z.string().min(1).optional(),
  /** Named export from `./native` implementing the target's native contract. */
  native: z.string().min(1).optional(),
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
  /**
   * What the module is (kit ≥ 2.21): a feature `"module"` (the default) or a
   * `"connector"` — a link to another company's service that serves one or
   * more modules (`adapter` / `adapters`). /admin lists connectors on
   * Connections instead of the Modules zone. A module with `adapter`,
   * `adapters` or `cms.settingsTabFor` counts as a connector even when it
   * doesn't say so (modules written before 2.21).
   */
  kind: z.enum(["module", "connector"]).default("module"),
  /**
   * Modules this one takes over (kit ≥ 2.21), e.g. a `slack` connector
   * replacing `chat-adapter-slack`. `pnpm mod add` removes each installed one
   * keeping its data (no drop migration) and hands its migration pins to this
   * module, which ships the same SQL. Only a module with no tables of its own
   * can be replaced by a connector; the two can never be installed together.
   */
  replaces: z.array(z.string().regex(SLUG_RE)).default([]),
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
      web: z.array(webRouteEntrySchema).default([]),
      native: z.array(routeEntrySchema).default([]),
    })
    .prefault({}),
  /**
   * Deprecated (kit 2.13): one 1x1 widget per platform. Use
   * `dashboard.member` instead; a module may not set both.
   */
  widgets: z
    .object({
      web: z.string().min(1).optional(),
      native: z.string().min(1).optional(),
    })
    .prefault({}),
  /**
   * Dashboard widgets (kit 2.13). `member`: widgets for the member dashboard
   * at /a, in 1x1 / 2x1 / 2x2 sizes; people arrange their own layout per
   * workspace. `admin`: widgets for the /admin Home (Payload's dashboard,
   * sized by width), components from `./admin`. See
   * .claude/skills/build-module/reference/dashboard-widgets.md.
   */
  dashboard: z
    .object({
      member: z.array(memberWidgetSchema).default([]),
      admin: z.array(adminWidgetSchema).default([]),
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
       * exclusive with `hasSettings`. The target must be a `requires` dep
       * or one of `adapters[].for`.
       *
       * Kit ≥ 2.21: a list of targets (a connector serving several modules).
       * `./payload` then exports `settingsTabs`, one `defineAdapterSettings`
       * result per target; tabs for targets that aren't installed are left
       * out.
       */
      settingsTabFor: z
        .union([z.string().min(1), z.array(z.string().min(1)).min(1)])
        .optional(),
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
  adapter: adapterEntrySchema.optional(),
  /**
   * Connector serving several modules (kit ≥ 2.21): one entry per target,
   * each shaped like `adapter`. Mutually exclusive with `adapter`. Targets
   * are OPTIONAL — they need not be in `requires`, and a target that isn't
   * installed is skipped by the generated registries. `./server` exports
   * `adapters: { <target>: contract }`. A module using it declares
   * `kitCompat >=2.21.0` (older kits ignore the key).
   */
  adapters: z.array(adapterEntrySchema).optional(),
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
       * Outside services, accounts and API keys the module needs, listed on
       * /admin/connections (id `<module>:<id>`) with their status and what
       * fixes them. An entry with `check: true` gets its status from
       * `./admin-server` → `connections[id]`; otherwise from its `envVars`
       * (set or not; values are never read out). docs/CONNECTIONS.md.
       */
      connections: z
        .array(
          z.object({
            id: z
              .string()
              .regex(/^[a-z][a-z0-9-]*$/, "kebab-case, e.g. api-key"),
            /** The service as people know it: "OpenAI". */
            name: z.string().min(1),
            category: z.enum(CONNECTION_CATEGORY_KEYS).default("integrations"),
            required: z
              .union([z.boolean(), z.literal("production")])
              .default(false),
            /** What depends on it: "Text messages to members". */
            uses: z.string().min(1),
            envVars: z
              .array(
                z
                  .string()
                  .regex(/^[A-Z][A-Z0-9_]*$/, "an env var name, e.g. API_KEY"),
              )
              .default([]),
            /** Admin-relative path that connects or fixes it. */
            settingsPath: z.string().startsWith("/").optional(),
            check: z.boolean().default(false),
            docs: z.url().optional(),
          }),
        )
        .default([]),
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

export type ModAdapterEntry = z.output<typeof adapterEntrySchema>;

/**
 * Every adapter entry of a module: `adapters`, else `[adapter]`, else none.
 * `exportName` is the `./server` export holding the contract (`adapters` keyed
 * by target for a multi-target connector, `adapter` otherwise).
 */
export function adapterEntries(
  m: Pick<ModuleManifest, "adapter" | "adapters">,
): (ModAdapterEntry & { multi: boolean })[] {
  if (m.adapters) return m.adapters.map((a) => ({ ...a, multi: true }));
  return m.adapter ? [{ ...m.adapter, multi: false }] : [];
}

/** The targets of `cms.settingsTabFor` as a list (empty when unset). */
export function settingsTabTargets(m: Pick<ModuleManifest, "cms">): string[] {
  const t = m.cms.settingsTabFor;
  if (t === undefined) return [];
  return Array.isArray(t) ? t : [t];
}

/**
 * Whether the module is a connector: `kind: "connector"`, or (modules written
 * before kit 2.21) it plugs into another module with `adapter`, `adapters` or
 * `cms.settingsTabFor`.
 */
export function moduleKind(
  m: Pick<ModuleManifest, "kind" | "adapter" | "adapters" | "cms">,
): "module" | "connector" {
  if (m.kind === "connector") return "connector";
  return m.adapter || m.adapters || m.cms.settingsTabFor !== undefined
    ? "connector"
    : "module";
}

export type ModuleManifestInput = z.input<typeof moduleManifestSchema>;
export type ModuleManifest = z.output<typeof moduleManifestSchema>;
export type ModNavEntry = ModuleManifest["nav"]["web"][number];
export type ModRouteEntry = ModuleManifest["routes"]["web"][number];
export type ModMemberWidget = ModuleManifest["dashboard"]["member"][number];
export type ModAdminWidget = ModuleManifest["dashboard"]["admin"][number];

/** A member widget with its size settled and its global key. */
export type ResolvedMemberWidget = ModMemberWidget & {
  key: string;
  defaultSize: WidgetSize;
};

/**
 * A module's member dashboard widgets. A module still on the deprecated
 * `widgets` field gets one 1x1 widget, id "main", titled after the module.
 */
export function memberWidgets(m: ModuleManifest): ResolvedMemberWidget[] {
  const list: ModMemberWidget[] =
    m.dashboard.member.length > 0
      ? m.dashboard.member
      : m.widgets.web || m.widgets.native
        ? [
            {
              id: "main",
              title: m.name,
              web: m.widgets.web,
              native: m.widgets.native,
              sizes: ["1x1"],
              audience: "everyone",
              default: { order: 100 },
            },
          ]
        : [];
  return list.map((w) => ({
    ...w,
    key: `${m.slug}:${w.id}`,
    defaultSize: w.defaultSize ?? w.sizes[0] ?? "1x1",
  }));
}

/**
 * Define a module manifest (the default export of
 * `modules/<slug>/module.config.ts`). Parses eagerly so a malformed
 * manifest fails at sync time with a precise zod error.
 */
export function defineModule(manifest: ModuleManifestInput): ModuleManifest {
  return moduleManifestSchema.parse(manifest);
}
