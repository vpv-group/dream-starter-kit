import path from "node:path";
import { fileURLToPath } from "node:url";
import type { CollectionConfig, Field } from "payload";
import { postgresAdapter } from "@payloadcms/db-postgres";
import { nodemailerAdapter } from "@payloadcms/email-nodemailer";
import { formBuilderPlugin } from "@payloadcms/plugin-form-builder";
import { nestedDocsPlugin } from "@payloadcms/plugin-nested-docs";
import { seoPlugin } from "@payloadcms/plugin-seo";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import { s3Storage } from "@payloadcms/storage-s3";
import { buildConfig } from "payload";
import sharp from "sharp";

import { APP_NAME } from "@acme/config/constants";
import { childOf, inSection } from "@acme/mod-kit";
import { composeCollectionTabs } from "@acme/mod-kit/payload";

import type { SmtpEnv } from "./lib/email/smtp";
import type { S3ConfigSource } from "./lib/s3-config";
import { adminOnlyApiTab } from "./lib/admin/api-tab";
import { contentTabs } from "./lib/admin/content-tabs";
import { formTabs } from "./lib/admin/form-tabs";
import { buildHomeDashboard } from "./lib/admin/home-widgets";
import { withListViews } from "./lib/admin/list-views";
import { resolveCmsCredentials } from "./lib/cms/derived-credentials";
import { generateMediaFileURL } from "./lib/cms/media-url";
import { noDocumentLock } from "./lib/cms/no-document-lock";
import { mergePayloadMigrations } from "./lib/cms/payload-migrations";
import { CMS_CLI_PROCESS_ENV, cmsPoolSizing } from "./lib/cms/pool-sizing";
import { isCronAuthorized } from "./lib/cron-secret";
import { pgConnectionOptions } from "./lib/db/bootstrap-core";
import { isGuardedPreview } from "./lib/db/preview-guard";
import { resolveSmtpConfig } from "./lib/email/smtp";
import { isModuleDisabledCached } from "./lib/mod/disabled-cache";
import { resolveS3Config } from "./lib/s3-config";
import {
  modCollections,
  modCoreCollectionTabs,
  modGlobals,
  modHomeWidgets,
  modPayloadMigrations,
  modPlugins,
} from "./mod/registry.payload.generated";
import { isAdmin, isStaff } from "./payload/access";
import { Audio } from "./payload/collections/Audio";
import { Banners } from "./payload/collections/Banners";
import { Categories } from "./payload/collections/Categories";
import { Comments } from "./payload/collections/Comments";
import { CommunityPosts } from "./payload/collections/CommunityPosts";
import { CommunitySpaces } from "./payload/collections/CommunitySpaces";
import { Enrollments } from "./payload/collections/Enrollments";
import { Events } from "./payload/collections/Events";
import { FeedTokens } from "./payload/collections/FeedTokens";
import { KitModules } from "./payload/collections/KitModules";
import { LegalPages } from "./payload/collections/LegalPages";
import { Lessons } from "./payload/collections/Lessons";
import { Locations } from "./payload/collections/Locations";
import { Media } from "./payload/collections/Media";
import { NavItems } from "./payload/collections/NavItems";
import { Notifications } from "./payload/collections/Notifications";
import { Onboarding } from "./payload/collections/Onboarding";
import { Pages } from "./payload/collections/Pages";
import { Photos } from "./payload/collections/Photos";
import { Posts } from "./payload/collections/Posts";
import { Reports } from "./payload/collections/Reports";
import { Reviews } from "./payload/collections/Reviews";
import { Series } from "./payload/collections/Series";
import { SpaceGroups } from "./payload/collections/SpaceGroups";
import { TagGroups, Tags } from "./payload/collections/Tags";
import { Users } from "./payload/collections/Users";
import { Videos } from "./payload/collections/Videos";
import {
  keepContractPendingColumns,
  keepContractPendingTables,
} from "./payload/contract-pending";
import { AuthenticationSettings } from "./payload/globals/AuthenticationSettings";
import { CommunitySettings } from "./payload/globals/CommunitySettings";
import { DreamSite } from "./payload/globals/DreamSite";
import { ImageGenerationSettings } from "./payload/globals/ImageGenerationSettings";
import { NativeNavigation } from "./payload/globals/NativeNavigation";
import { ProfileFields } from "./payload/globals/ProfileFields";
import { SiteSettings } from "./payload/globals/SiteSettings";
import { ThemeSettings } from "./payload/globals/ThemeSettings";
import { withFavoritesCleanup } from "./payload/hooks/favorites-cleanup";
import {
  withCollectionCacheInvalidation,
  withGlobalCacheInvalidation,
} from "./payload/hooks/revalidate-cache";
import { coreTasks } from "./payload/jobs";
import { migrations } from "./payload/migrations";
// Side effect: module Payload hooks (e.g. billing's plan sync) may use a
// "Connect with …" (Meet Dream) connection. Lazy inside — CLI-safe.
import "./lib/mod/connector-broker";
import "./lib/mod/host-services";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// PAYLOAD_SECRET / PAYLOAD_DATABASE_URL when set; otherwise derived from the
// Supabase env the Vercel integration injects, so a clone-and-connect deploy
// needs no manual CMS setup (see lib/cms/derived-credentials.ts — the runtime
// DB bootstrap creates the payload_cms role with the same derived password).
const cmsCredentials = resolveCmsCredentials();

// `next build` prerenders the public pages before any server has booted, so on
// a fresh project Payload can't connect yet — the payload_cms role is created
// at first server boot by the runtime DB bootstrap (lib/db/bootstrap.ts), not
// at build time. Every build-time reader already degrades to defaults
// (lib/payload.ts), but the adapter logs a pino ERROR ("cannot connect to
// Postgres") before throwing; silence the logger for that expected failure so
// build output stays clean. NEXT_PHASE is set by Next itself during the build.
const buildPhase = process.env.NEXT_PHASE === "phase-production-build";
// A preview deployment of an unmerged branch must not run boot migrations
// against the (usually shared, production) database — lib/db/preview-guard.ts.
const guardedPreview = isGuardedPreview({
  VERCEL_ENV: process.env.VERCEL_ENV,
  DB_BOOTSTRAP: process.env.DB_BOOTSTRAP,
});

// `pnpm cms:seed` / `pnpm cms:backfill-users` set this marker (via
// scripts/mark-cli-process.mjs) so the one-shot CLI process gets a wider pool
// than a serverless instance. Internal process marker, not user config.
const cliProcess = process.env[CMS_CLI_PROCESS_ENV] === "true";

// Outgoing email for the app's own notices (e.g. the phone-changed security
// email, payload/hooks/notify-contact-change.ts) via SMTP_* — see
// lib/email/smtp.ts. Unset → Payload's default: emails are logged, not sent.
const smtp = resolveSmtpConfig(process.env as SmtpEnv);

// S3 (Supabase Storage) config — dedicated keys or derived Supabase
// session-token mode (see lib/s3-config.ts). Falls back to empty credentials
// when unconfigured so the adapter still registers (uploads no-op until set).
const s3 = resolveS3Config(process.env as S3ConfigSource) ?? {
  bucket: process.env.S3_BUCKET ?? "cms-media",
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION,
  forcePathStyle: true as const,
  credentials: { accessKeyId: "", secretAccessKey: "" },
};

/**
 * A module's list gets a row of numbers above it when the module supplies
 * them (`./admin-server` → `listStats`); the component shows nothing
 * otherwise (payload/components/lists/ModuleListStats.tsx).
 */
function withModuleListStats(collection: CollectionConfig): CollectionConfig {
  const components = collection.admin?.components ?? {};
  return {
    ...collection,
    admin: {
      ...collection.admin,
      components: {
        ...components,
        beforeListTable: [
          "~/payload/components/lists/ModuleListStats#ModuleListStats",
          ...(components.beforeListTable ?? []),
        ],
      },
    },
  };
}

/** The kit's own collections (modules' come from the generated registry). */
const CORE_COLLECTIONS: CollectionConfig[] = [
  // In the sidebar's section order, which is also the order of Payload's
  // "All Collections" list on Home. Within Content, the collections with
  // folders keep the order they were first registered in (Media first,
  // Locations before Events): it is the order of a stored enum, and changing
  // it would mean a migration that rewrites the column.
  // Content
  Media,
  Posts,
  Videos,
  Audio,
  Photos,
  Series,
  Lessons,
  Locations,
  Events,
  Categories,
  Tags,
  TagGroups,
  // Community
  SpaceGroups,
  CommunitySpaces,
  CommunityPosts,
  Comments,
  Reviews,
  Reports,
  // People
  Users,
  Enrollments,
  FeedTokens,
  // Marketing
  Notifications,
  Banners,
  // Channels
  Pages,
  LegalPages,
  NavItems,
  Onboarding,
  // System (framework-owned: the module install registry)
  KitModules,
];

/**
 * Background Jobs: render Payload's own `error` field (it sits inside the
 * jobs collection's tabs) with the kit's one-line Error cell (W33).
 */
function withJobErrorCell(fields: Field[]): Field[] {
  return fields.map((field): Field => {
    if (field.type === "tabs") {
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({
          ...tab,
          fields: withJobErrorCell(tab.fields),
        })),
      };
    }
    if ("name" in field && field.name === "error") {
      return {
        ...field,
        admin: {
          ...field.admin,
          components: {
            ...field.admin?.components,
            Cell: "~/payload/components/jobs/JobErrorCell#JobErrorCell",
          },
        },
      } as Field;
    }
    return field;
  });
}

export default buildConfig({
  ...(buildPhase ? { logger: { options: { level: "silent" } } } : {}),
  // Payload's own admin auth (content editors), separate from Supabase Auth.
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname, "app/(payload)") },
    // Home: Payload's dashboard with the kit's widgets and the installed
    // modules' tiles and cards; the default layout differs for admins and
    // other staff (lib/admin/home-widgets.ts).
    dashboard: buildHomeDashboard(modHomeWidgets),
    // The header's account picture: the profile photo, else initials.
    avatar: {
      Component: "~/payload/components/account/ProfileAvatar#ProfileAvatar",
    },
    // "Nov 29, 2026 4:05 PM" in every date column and field (PLAN §14.5).
    dateFormat: "MMM d, yyyy h:mm a",
    // Favicon set for the /admin chrome (same RealFaviconGenerator output in
    // /public). Payload's meta extends Next.js Metadata, so we declare the SVG +
    // PNG + apple-touch icons explicitly rather than relying on Payload's default.
    meta: {
      // "Posts – Dream Admin". Payload's meta is fixed at build time, so it
      // takes the app-name constant, not Theme Settings branding.
      titleSuffix: ` – ${APP_NAME} Admin`,
      icons: [
        { rel: "icon", type: "image/x-icon", url: "/favicon.ico" },
        { rel: "icon", type: "image/svg+xml", url: "/favicon.svg" },
        {
          rel: "icon",
          type: "image/png",
          sizes: "96x96",
          url: "/favicon-96x96.png",
        },
        {
          rel: "apple-touch-icon",
          sizes: "180x180",
          url: "/apple-touch-icon.png",
        },
      ],
    },
    // Always in the import map: module pages render modules' own settings
    // components through this one wrapper (payload/components/
    // ModuleAdminSettings.tsx), so installing a module never needs a new
    // import-map entry.
    dependencies: {
      moduleAdminSettings: {
        path: "~/payload/components/ModuleAdminSettings#ModuleAdminSettings",
        type: "component",
      },
      // Generic array row label (label · key · archived), referenced by
      // modules as ROW_LABEL_COMPONENT from @acme/mod-kit/payload. Pinned
      // here because modules can't add import-map entries.
      labelRowLabel: {
        path: "~/payload/components/LabelRowLabel#LabelRowLabel",
        type: "component",
      },
      // A module's own admin components (manifest admin.components), placed
      // by its collections with modAdminComponent() from
      // @acme/mod-kit/payload and looked up in the generated registry.
      modComponent: {
        path: "~/payload/components/ModComponent#ModComponent",
        type: "component",
      },
    },
    components: {
      // Dream brand marks in the admin chrome: the icon in the breadcrumb
      // (step-nav home) and the logo on the login/reset/unauthorized screens.
      // See payload/components/BrandIcon.tsx + BrandLogo.tsx.
      graphics: {
        Icon: "~/payload/components/BrandIcon#BrandIcon",
        Logo: "~/payload/components/BrandLogo#BrandLogo",
      },
      // On first boot (no content yet) this redirects the freshly-created admin
      // to /cms-setup, which seeds demo content with a progress bar. Self-
      // disables once the CMS has content. See payload/components/SeedGate.tsx.
      beforeDashboard: [
        "~/payload/components/SeedGate#SeedGate",
        "~/payload/components/DreamSiteSync#DreamSiteSync",
        // Home's title and greeting, above the dashboard's widgets.
        "~/payload/components/home/HomeHeader#HomeHeader",
      ],
      // The Alerts button at the top right of every admin page: a count and
      // a popup of what needs someone (payload/components/alerts/).
      // The assistant button beside it opens the docked assistant
      // (manifest admin.assistant; payload/components/assistant/).
      actions: [
        "~/payload/components/assistant/AssistantButton#AssistantButton",
        "~/payload/components/alerts/AlertsBell#AlertsBell",
      ],
      // Wraps every admin route and injects the site theme (the published
      // theme-settings global) as Payload's own CSS variables, so the admin
      // follows the same theme as the front end. See
      // payload/components/ThemeStyleProvider.tsx.
      providers: [
        "~/payload/components/ThemeStyleProvider#ThemeStyleProvider",
        // Supabase + react-query for module settings components on their
        // module's page (manifest admin.settingsComponent).
        "~/payload/components/ModAdminProviders#ModAdminProviders",
        // The admin assistant's dock (open from the header, ⌘/Ctrl + I or
        // Home's composer); it lives across page navigation.
        "~/payload/components/assistant/AssistantDock#AssistantDock",
        // Phones: Search · Home, Content, People, ☰ · Assistant at the
        // bottom, like the web app's tab bar (payload/components/nav).
        "~/payload/components/nav/AdminTabBar#AdminTabBar",
        // Phones: a list header is its title, Create New and a ⋯ menu.
        "~/payload/components/nav/MobileListHeader#MobileListHeader",
      ],
      // CMS auth is SSO from the Supabase session (no payload-token), so the
      // default logout can't end the session. Replace it with one that signs out
      // of Supabase and returns to the host root. See payload/components/LogoutButton.tsx.
      logout: { Button: "~/payload/components/LogoutButton#LogoutButton" },
      // The sidebar: Home, the kit's sections, a group per module, then
      // Settings and System; built from what's installed, enabled and
      // readable. Groups are an accordion. See payload/components/AdminNav.tsx
      // and docs/design/admin-navigation/PLAN.md §5.
      Nav: "~/payload/components/AdminNav#AdminNav",
      // The bars above every admin page, in one wrapper (payload/components/
      // alerts/HeaderBars.tsx) that the sidebar and the assistant make room
      // for:
      // - the "Previewing draft theme" bar, for the person previewing a draft
      //   from Theme Settings → Admin (payload/components/theme/);
      // - the most urgent critical alert, or else "Updates available" with
      //   Update / Update all when the kit or a module is behind (admins
      //   only; alerts/AdminHeaderBar.tsx, updates/UpdatesAlert.tsx).
      header: ["~/payload/components/alerts/HeaderBars#HeaderBars"],
      // The gear menu at the foot of the sidebar: Modules, Updates and Your
      // Account (payload/components/nav/SettingsMenu.tsx). "Updates" itself
      // is a System link in the sidebar (AdminNav).
      settingsMenu: ["~/payload/components/nav/SettingsMenu#SettingsMenu"],
      // Module install/update/remove lives on the Modules collection screen
      // (payload/collections/KitModules.ts + payload/components/modules/).
      views: {
        // /admin/module-settings/<slug> → the module's page (its settings).
        moduleSettings: {
          Component:
            "~/payload/components/ModuleSettingsRedirect#ModuleSettingsRedirect",
          path: "/module-settings/:slug",
        },
        // /admin/updates — automatic updates for the kit and modules
        // (payload/components/updates/UpdatesView.tsx).
        updates: {
          Component: "~/payload/components/updates/UpdatesView#UpdatesView",
          path: "/updates",
        },
        // /admin/settings — All Settings: every place that configures the
        // site; /admin/connections — the installed connectors and their
        // state; /admin/modules/<slug> — a module's page, with
        // /admin/modules/<slug>/settings going on to its settings
        // (payload/components/settings/).
        allSettings: {
          Component:
            "~/payload/components/settings/AllSettingsView#AllSettingsView",
          path: "/settings",
        },
        connections: {
          Component:
            "~/payload/components/settings/ConnectionsView#ConnectionsView",
          path: "/connections",
        },
        moduleOverview: {
          Component:
            "~/payload/components/settings/ModuleOverviewView#ModuleOverviewView",
          path: "/modules/:slug",
        },
        moduleOverviewSettings: {
          Component:
            "~/payload/components/settings/ModuleOverviewView#ModuleOverviewView",
          path: "/modules/:slug/settings",
        },
        // /admin/roles-permissions — Settings → Roles & Permissions
        // (docs/ROLES.md; payload/components/roles/).
        rolesPermissions: {
          Component:
            "~/payload/components/roles/RolesPermissionsView#RolesPermissionsView",
          path: "/roles-permissions",
        },
        // /admin/view-as/:id — Users → ⋯ → View as User: a read-only page of
        // what one member sees (payload/components/view-as/).
        viewAsUser: {
          Component:
            "~/payload/components/view-as/ViewAsUserView#ViewAsUserView",
          path: "/view-as/:id",
        },
        // /admin/ai-agents — Channels → AI Agents: the MCP server's address
        // and the clients staff connected (payload/components/ai-agents/).
        aiAgents: {
          Component: "~/payload/components/ai-agents/AiAgentsView#AiAgentsView",
          path: "/ai-agents",
        },
        // /admin/alerts — everything that needs someone, from the kit and
        // the installed modules (payload/components/alerts/AlertsView.tsx).
        alerts: {
          Component: "~/payload/components/alerts/AlertsView#AlertsView",
          path: "/alerts",
        },
        // /admin/navigation/app — Navigation → iOS & Android App (the native
        // tab bar editor; the second tab of the Navigation family).
        appNavigation: {
          Component:
            "~/payload/components/navigation/AppNavigationView#AppNavigationView",
          path: "/navigation/app",
        },
      },
    },
  },
  // Admin at /admin; REST API moved OFF /api to /cms-api so it never collides
  // with the app's existing /api/chat, /api/stripe/*, /api/push/* routes.
  routes: {
    admin: "/admin",
    api: "/cms-api",
  },
  // The kit uses the REST API (/cms-api) and the Local API only, and mounts
  // no GraphQL route, so Payload needn't build a GraphQL schema at boot.
  graphQL: { disable: true },
  collections: [
    // The kit's own collections, plus the tabs modules add to them (billing's
    // Subscriptions tab on Users: the collection-tabs seam, docs/MODULES.md).
    // Saved views and Group By on the kit's lists (lib/admin/list-views.ts).
    ...composeCollectionTabs(
      CORE_COLLECTIONS,
      modCoreCollectionTabs,
      isModuleDisabledCached,
    ).map(withListViews),
    // Installed modules' collections (generated registry — `pnpm mod sync`),
    // each with room above its list for the numbers its module supplies.
    ...modCollections.map(withModuleListStats),
  ]
    .map(noDocumentLock)
    .map(adminOnlyApiTab)
    .map(withCollectionCacheInvalidation)
    .map(withFavoritesCleanup),
  globals: [
    SiteSettings,
    ThemeSettings,
    ImageGenerationSettings,
    ProfileFields,
    AuthenticationSettings,
    CommunitySettings,
    DreamSite,
    NativeNavigation,
    // Installed modules' globals incl. their settings screens (§1.7)
    ...modGlobals,
  ]
    .map(noDocumentLock)
    .map(adminOnlyApiTab)
    .map(withGlobalCacheInvalidation),
  // One shared, cross-collection folder tree ("Browse by Folder") for the
  // collections that enable `folders: true`.
  folders: { browseByFolder: true },
  // Saved list views (Payload's query presets) on the kit's lists
  // (lib/admin/list-views.ts). Anyone who can open /admin may save and read
  // views (Payload's default); on top of Only Me / Everyone / Specific
  // Users, a view can be left for admins to change or remove, which is how
  // the seeded shared views are kept.
  queryPresets: {
    access: {},
    constraints: {
      update: [{ label: "Admins", value: "admins", access: isAdmin }],
      delete: [{ label: "Admins", value: "admins", access: isAdmin }],
    },
  },
  // Payload Jobs Queue — the app's background work (payload/jobs) plus
  // scheduled publishing (`schedulePublish` on the content collections).
  // Supabase Cron calls `GET /cms-api/payload-jobs/run?allQueues=true` every
  // minute with the cron bearer secret (lib/cron-secret.ts); the endpoint
  // queues due scheduled tasks, then runs a bounded batch. Signed-in staff
  // may also trigger it. Never `autoRun` — it doesn't work on serverless.
  jobs: {
    tasks: coreTasks,
    // Show Payload's jobs collection under System as "Background Jobs",
    // read-only and for admins. With `deleteJobOnComplete`, what's listed is
    // the work still waiting and the work that failed.
    // A failed job has Retry (its page, and ⋯ Retry Selected on the list):
    // a fresh copy is queued (lib/admin/jobs.ts).
    jobsCollectionOverrides: ({ defaultJobsCollection }) =>
      withListViews({
        ...defaultJobsCollection,
        labels: { singular: "Background Job", plural: "Background Jobs" },
        admin: {
          ...defaultJobsCollection.admin,
          ...inSection("system", 30),
          hidden: false,
          useAsTitle: "taskSlug",
          defaultColumns: [
            "taskSlug",
            "queue",
            "hasError",
            "error",
            "totalTried",
            "waitUntil",
            "createdAt",
          ],
          description:
            "Work that runs in the background. Finished jobs are removed, so this lists what is waiting and what failed.",
          components: {
            ...defaultJobsCollection.admin?.components,
            edit: {
              ...defaultJobsCollection.admin?.components?.edit,
              beforeDocumentControls: [
                "~/payload/components/jobs/RetryJobs#RetryJobButton",
              ],
            },
            listMenuItems: [
              "~/payload/components/jobs/RetryJobs#RetrySelectedJobs",
            ],
          },
        },
        // Payload's own `error` field (inside its tabs), shown as a one-line
        // Error column (W33).
        fields: withJobErrorCell(defaultJobsCollection.fields),
        access: {
          ...defaultJobsCollection.access,
          read: isAdmin,
          create: () => false,
          update: () => false,
          delete: isAdmin,
        },
      }),
    access: {
      run: ({ req }) =>
        Boolean(req.user) ||
        isCronAuthorized(req.headers.get("authorization"), {
          CRON_SECRET: process.env.CRON_SECRET,
          SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
          SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
        }),
    },
    deleteJobOnComplete: true,
  },
  editor: lexicalEditor(),
  secret: cmsCredentials.secret ?? "",
  // Generated types are published from the @acme/cms package so the Expo app and
  // shared hooks can import them without pulling in Payload's Node runtime.
  typescript: {
    // Don't emit the `declare module 'payload'` augmentation into the shared
    // types package — that would force `payload` to be a dependency of
    // @acme/cms and the Expo app. We re-declare it locally where Payload's
    // Local API is used: apps/nextjs/src/payload-augment.d.ts.
    declare: false,
    // Only `pnpm cms:gen-types` writes the types file, and it runs Prettier
    // afterwards. Payload's own generation (on every non-production boot —
    // `next dev`, cms:migrate, cms:seed, db:reset — and on dev hot reload)
    // writes it unformatted, which shows up as a spurious diff and fails
    // CI's `@acme/cms#format` check when committed. The explicit
    // `payload generate:types` command ignores this flag.
    autoGenerate: false,
    outputFile: path.resolve(
      dirname,
      "../../../packages/cms/src/payload-types.ts",
    ),
  },
  db: postgresAdapter({
    // pgConnectionOptions gives the pool libpq ssl semantics (sslmode=require
    // → encrypted-unverified, param stripped) — hosted Supabase's self-rooted
    // cert chain fails pg's default verify-full handling otherwise. Local
    // plaintext URLs pass through untouched.
    //
    // This is the PER-REQUEST query pool, so it uses `runtimeDatabaseUrl`: on
    // the Vercel<->Supabase integration that's the TRANSACTION-mode pooler
    // (6543), NOT the session-mode one (5432) that the bootstrap / DDL /
    // advisory-lock paths use (`databaseUrl`). Why: a fresh deploy cold-starts
    // many serverless instances at once, each with its own pool; session mode
    // dedicates one Postgres backend per client and caps clients at ~pool_size
    // (15) per role, so the burst collectively blew the cap and every request
    // 500'd with "EMAXCONNSESSION max clients reached in session mode" for the
    // first 1-3 minutes after a deploy. Transaction mode (Supavisor) holds a
    // backend only for the duration of a transaction, so it multiplexes and has
    // no per-role client cap to exhaust. See resolveRuntimeDbUrl.
    //
    // Transaction-mode caveats, both satisfied here:
    //   - Prepared statements: a multiplexed pooler can't keep SESSION-level
    //     named prepared statements (the next query may land on a different
    //     backend). Payload's adapter is `@payloadcms/db-postgres` on drizzle +
    //     node-postgres (`pg`), and `pg` uses the UNNAMED prepared statement
    //     (re-parsed per execute, never persisted) — safe per-transaction. We
    //     don't issue `.prepare()`d statements, so nothing to disable.
    //   - search_path: the role itself carries `alter role payload_cms set
    //     search_path = cms` (cmsProvisionStatements / 00_cms_role.sql), so every
    //     backend the pooler hands out resolves `cms` regardless of multiplexing;
    //     the URL's `options=-c search_path=cms` reinforces it, and Payload also
    //     schema-qualifies identifiers from `schemaName: "cms"`.
    //
    // The pool stays SMALL per instance: `max: 2` is plenty for a read-heavy
    // request and keeps each instance's footprint on the shared pooler modest
    // (transaction mode lifts the hard session cap, but courtesy still matters).
    // Starvation must FAIL, not wait: pg's default acquire wait is infinite, so
    // a wedged pool used to ride out Vercel's 300s timeout — and the killed
    // invocation left its transaction open, poisoning the still-warm Fluid
    // instance (and pinning Supavisor slots) for every later request.
    // connectionTimeoutMillis bounds the acquire wait; idle connections are
    // released quickly so frozen instances give slots back; and
    // idle_in_transaction_session_timeout has Postgres reap abandoned
    // transactions (releasing their row locks + pooler slots) within 60s.
    // Hook authors: always pass `req` to nested Local API calls — a req-less
    // call inside a transaction checks out a second connection and is exactly
    // how such a wedge forms (see payload/hooks/validate-custom-fields.ts).
    //
    // The sizing (max 2 / 20s idle / 15s acquire) lives in lib/cms/pool-sizing.ts;
    // only the CMS CLI scripts get a wider pool there (dev push introspection
    // queries every table concurrently and starves a 2-connection pool).
    pool: {
      ...pgConnectionOptions(cmsCredentials.runtimeDatabaseUrl),
      ...cmsPoolSizing({ cli: cliProcess }),
      idle_in_transaction_session_timeout: 60_000,
    },
    // Payload owns its own Postgres schema, isolated from the RLS-governed
    // `public` tables. It connects as the least-privilege `payload_cms` role.
    schemaName: "cms",
    // Dev/CI auto-creates the cms tables via dev "push" (so a fresh clone needs
    // no migration step). Push runs only at Payload INIT — if the database is
    // wiped while the server is running (`supabase db reset` without
    // `pnpm db:reset`), the first-login flows self-heal by applying the
    // committed migrations at request time (lib/cms/ensure-schema.ts).
    // In production (NODE_ENV=production) push is OFF; instead
    // Payload runs `prodMigrations` automatically on first connect, so a fresh
    // prod database self-provisions the cms schema on the first request — no
    // separate `pnpm cms:migrate` deploy step required (it stays idempotent via
    // the cms.payload_migrations ledger). After changing a collection, regenerate
    // with `pnpm cms:migrate:create` and commit the new file in payload/migrations.
    push: process.env.NODE_ENV !== "production",
    // Removed collections' tables kept for one release stay in the pushed
    // schema, so dev push doesn't try (and fail) to drop them — see
    // payload/contract-pending.ts.
    beforeSchemaInit: [keepContractPendingTables],
    // …and removed fields' columns, so dev push never stops on a "data
    // loss" prompt for them (payload/contract-pending.ts).
    afterSchemaInit: [keepContractPendingColumns],
    // Core + module migrations merged by timestamp prefix, each name once;
    // Payload's cms.payload_migrations ledger keys by name, so boot runs stay
    // idempotent.
    //
    // NOT registered during `next build`. In production mode the adapter runs
    // `prodMigrations` automatically the first time it connects (db-postgres
    // `connect.ts`) — but `next build` also runs in production mode and warms
    // Payload while prerendering pages. If the build's database was ever dev-
    // pushed (e.g. a local `pnpm dev`/`pnpm cms:seed` ran first, leaving the
    // `batch: -1` dev marker in `cms.payload_migrations`), that auto-migrate
    // hits Payload's interactive "you've run in dev mode … run migrations?
    // (y/N)" prompt. The non-TTY build workers block on it until the 60s
    // per-page timeout fires, so static generation flakes/fails (it passed on
    // a freshly-migrated DB with no dev marker, e.g. CI's healthy-stack job —
    // hence the intermittence). The build never needs migrations run anyway;
    // gating them to the real server boot removes the prompt path entirely.
    // `NEXT_PHASE` is propagated to the static-gen worker processes, so the
    // gate holds there too.
    // Also not registered on a guarded preview deployment (see above).
    prodMigrations:
      buildPhase || guardedPreview
        ? undefined
        : // Core + module migrations, each name ONCE: `mod sync` also copies
          // module migrations into payload/migrations (see
          // lib/cms/payload-migrations.ts — a duplicate broke fresh boots).
          mergePayloadMigrations(migrations, modPayloadMigrations),
    migrationDir: path.resolve(dirname, "payload/migrations"),
  }),
  sharp,
  ...(smtp ? { email: nodemailerAdapter(smtp) } : {}),
  plugins: [
    s3Storage({
      // photos + audio are upload collections in their own right (the app's
      // Photos/Podcast sections); prefixes keep their objects separated from
      // the general media store inside the one bucket.
      //
      // `disablePayloadAccessControl: true` + `generateFileURL` make every
      // upload resolve to its PUBLIC Supabase Storage object URL instead of the
      // access-controlled `/cms-api/<coll>/file/<filename>` path. That path
      // boots Payload and opens a Postgres connection per image request; a
      // public page of many images × concurrent visitors can saturate
      // Supabase's pooler ("EMAXCONN … limit: 200") and 500 the site. The
      // cms-media bucket is public-read by design, so serving the CDN URL
      // directly is correct and costs zero DB connections. See lib/cms/media-url.ts.
      collections: {
        media: {
          disablePayloadAccessControl: true,
          generateFileURL: generateMediaFileURL,
        },
        photos: {
          prefix: "photos",
          disablePayloadAccessControl: true,
          generateFileURL: generateMediaFileURL,
        },
        audio: {
          prefix: "audio",
          disablePayloadAccessControl: true,
          generateFileURL: generateMediaFileURL,
        },
      },
      // Raw process.env (the Payload CLI loads this config without full env
      // validation). resolveS3Config supports dedicated S3 keys OR Supabase
      // session-token mode (deriving endpoint + region), so a Vercel↔Supabase
      // integration deploy needs zero S3-specific env. Falls back to empty
      // credentials when unconfigured (uploads just won't work — image
      // generation's isS3Configured guard skips before spending on the gateway).
      bucket: s3.bucket,
      config: {
        endpoint: s3.endpoint,
        region: s3.region,
        forcePathStyle: true, // required for Supabase's S3-compatible endpoint
        credentials: s3.credentials,
      },
    }),
    seoPlugin({
      collections: [
        "posts",
        "videos",
        "audio",
        "photos",
        "pages",
        "legal",
        "events",
        "locations",
        // Series places the same `meta` fields itself, in its SEO tab.
      ],
      uploadsCollection: "media",
    }),
    // Hierarchies (parent + auto-maintained breadcrumbs) for taxonomy, page
    // trees and community space groups.
    nestedDocsPlugin({
      collections: ["categories", "pages", "space-groups"],
    }),
    formBuilderPlugin({
      fields: {
        text: true,
        textarea: true,
        email: true,
        select: true,
        checkbox: true,
        number: true,
        message: true,
        country: false,
        state: false,
        payment: false,
      },
      redirectRelationships: ["pages"],
      formOverrides: {
        admin: {
          ...inSection("marketing", 30),
          description:
            "Forms for your pages: contact, sign-up and more. Each one lists what people sent.",
        },
        // Saved views (lib/admin/list-views.ts lists "forms").
        enableQueryPresets: true,
        // Surface a form's submissions inline (inverse of form-submissions.form)
        // so the form is the single page for both — submissions are hidden from
        // the nav below.
        // Tabs (PLAN §11.15): Fields · Confirmation · Emails · Submissions.
        // Unnamed, so the plugin's columns stay where they are.
        fields: ({ defaultFields }) => formTabs(defaultFields),
      },
      // A child of Forms: reached from a form's Submissions tab, not the
      // sidebar, but its pages still open (`group: false`, not hidden).
      formSubmissionOverrides: {
        admin: {
          ...childOf("forms"),
          useAsTitle: "formTitle",
          description:
            "What people sent through your forms. Each form's Submissions tab lists its own.",
        },
        access: { read: isStaff, delete: isStaff },
        fields: ({ defaultFields }) => [
          ...defaultFields,
          {
            // The page title: the form's title (linked virtual field: no
            // column).
            name: "formTitle",
            label: "Form Title",
            type: "text",
            virtual: "form.title",
            admin: { hidden: true },
          },
        ],
      },
    }),
    // Plugins registered by installed modules (generated registry). A
    // plugin can mutate the whole Payload config — the widest module
    // power; install PRs flag it prominently (MODULES-PLAN.md §3.2).
    ...modPlugins,
    // Content · SEO tabs on published content (after the SEO and nested-docs
    // plugins, so their fields are in place). Unnamed tabs: no schema change.
    contentTabs([
      "posts",
      "videos",
      "audio",
      "photos",
      "pages",
      "legal",
      "events",
      "locations",
    ]),
  ],
});
