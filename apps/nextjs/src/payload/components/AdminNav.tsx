import type {
  LabelFunction,
  PayloadComponent,
  PayloadRequest,
  ServerProps,
  StaticLabel,
} from "payload";
import { NavHamburger, NavWrapper } from "@payloadcms/next/client";
import { Logout } from "@payloadcms/ui";
import { RenderServerComponent } from "@payloadcms/ui/elements/RenderServerComponent";
import { PREFERENCE_KEYS } from "payload/shared";

import {
  can,
  CORE_PERMISSIONS,
  permissionsOf,
} from "@acme/mod-kit/permissions";

import type { NavEntity, NavLink } from "~/lib/admin/nav-model";
import { env } from "~/env";
import { aiAgentsNavLinks, mcpStatus } from "~/lib/admin/ai-agents";
import { NAV_EXTRA_PATHS } from "~/lib/admin/families";
import { hasOwnSettings } from "~/lib/admin/modules";
import { getNavBadges } from "~/lib/admin/nav-badges";
import { buildNavModel, NAV_PINS_PREFERENCE_KEY } from "~/lib/admin/nav-model";
import { getAdminPreference, isAdminUser } from "~/lib/admin/provider-utils";
import { disabledModuleSlugs } from "~/lib/mod/enabled";
import {
  modAdminNav,
  modAdminSettings,
} from "~/mod/registry.payload.generated";
import { AdminNavGroups, SettingsMenuButton } from "./AdminNavClient";

type NavPreferences = {
  groups?: Partial<Record<string, { open?: boolean }>>;
} | null;

type Readable = Partial<Record<string, { read?: unknown }>> | undefined;

/**
 * Custom Payload admin sidebar (`admin.components.Nav`).
 *
 * Same chrome as Payload's DefaultNav (wrapper, hamburger, before/after slots,
 * settings menu, logout), with the kit's own structure for the links
 * (docs/design/admin-navigation/PLAN.md §5):
 *
 * - Home first, then the kit's sections in a fixed order, a "Modules" zone
 *   with one group per module that has screens of its own, then Settings and
 *   System. A section with nothing in it isn't shown.
 * - What's in each group comes from each collection's / global's placement
 *   (`inSection()` / `childOf()`, or the owning module's `admin.section`), from
 *   what the signed-in user may read, and from which modules are enabled.
 * - Links with work waiting carry a count pill (lib/admin/nav-badges.ts).
 *
 * The structure is computed by `buildNavModel` (lib/admin/nav-model.ts); the
 * accordion behavior is in AdminNavClient.tsx. DefaultNav keeps per-group
 * open/closed state in the `nav` preference; this reads the same preference
 * to pick the group to open when no page in the nav is active (Home).
 */
export async function AdminNav(props: ServerProps & { req?: PayloadRequest }) {
  const {
    documentSubViewType,
    i18n,
    locale,
    params,
    payload,
    permissions,
    req,
    searchParams,
    user,
    viewType,
    visibleEntities,
  } = props;

  const {
    admin: {
      components: {
        afterNav,
        afterNavLinks,
        beforeNav,
        beforeNavLinks,
        logout,
        settingsMenu,
      },
    },
    collections,
    globals,
  } = payload.config;

  const clientProps = { documentSubViewType, viewType };
  const serverProps = {
    i18n,
    locale,
    params,
    payload,
    permissions,
    searchParams,
    user,
  };
  const render = (
    Component: PayloadComponent | PayloadComponent[] | undefined,
    key?: string,
  ) =>
    RenderServerComponent({
      clientProps,
      Component,
      importMap: payload.importMap,
      key,
      serverProps,
    });

  // What this user may see: not hidden (Payload's visibleEntities, which also
  // drops a disabled module's collections) and readable under access control.
  const canRead = (readable: Readable, slug: string) =>
    Boolean(readable?.[slug]?.read);
  const entities: NavEntity[] = [
    ...collections
      .filter(
        ({ slug }) =>
          visibleEntities?.collections.includes(slug) &&
          canRead(permissions?.collections as Readable, slug),
      )
      .map((collection): NavEntity => ({
        type: "collection",
        slug: collection.slug,
        label: translateLabel(collection.labels.plural, i18n),
        group: translateGroup(collection.admin.group, i18n),
        placement: collection.admin.custom ?? {},
      })),
    ...globals
      .filter(
        ({ slug }) =>
          visibleEntities?.globals.includes(slug) &&
          canRead(permissions?.globals as Readable, slug),
      )
      .map((global): NavEntity => ({
        type: "global",
        slug: global.slug,
        label: translateLabel(global.label, i18n),
        group: translateGroup(global.admin.group, i18n),
        placement: global.admin.custom,
      })),
  ];

  const isAdmin = isAdminUser(user);
  const canManageRoles = can(user, CORE_PERMISSIONS.rolesManage, "all");
  // Custom views that sit in the sidebar. Each view checks access itself too.
  const links: NavLink[] = [
    // Settings → Roles & Permissions (docs/ROLES.md).
    ...(canManageRoles
      ? [
          {
            id: "nav-roles-permissions",
            label: "Roles & Permissions",
            path: "/roles-permissions",
            section: "settings" as const,
            order: 30,
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: "nav-all-settings",
            label: "All Settings",
            path: "/settings",
            section: "settings" as const,
            order: 1,
          },
          {
            id: "nav-connections",
            label: "Connections",
            path: "/connections",
            section: "settings" as const,
            order: 50,
          },
          {
            id: "nav-updates",
            label: "Updates",
            path: "/updates",
            section: "system" as const,
            order: 20,
          },
          // Only once the MCP server has a signing secret (docs/MCP.md).
          ...aiAgentsNavLinks(mcpStatus(env)),
        ]
      : []),
  ];

  const disabledModules = await disabledModuleSlugs();
  const groups = buildNavModel({
    entities,
    // A module's own settings panel counts as settings too.
    modules: modAdminNav.map((mod) => ({
      ...mod,
      hasSettings: hasOwnSettings(mod, modAdminSettings),
    })),
    links,
    disabledModules,
    badges: req ? await getNavBadges(req, disabledModules) : [],
    isAdmin,
    permissions: permissionsOf(user),
    extraPaths: NAV_EXTRA_PATHS,
    pinned: req
      ? ((
          await getAdminPreference<{ pinned?: string[] }>(
            req,
            NAV_PINS_PREFERENCE_KEY,
          ).catch(() => null)
        )?.pinned ?? [])
      : [],
  });

  // The group to open when no page in the nav is active (Home): the one the
  // user last opened. Before they have opened any, all stay closed.
  const savedGroups = (await getNavPreferences(req))?.groups ?? {};
  const preferredOpenGroup =
    groups.find((group) => savedGroups[group.key]?.open)?.key ?? null;

  const LogoutComponent = RenderServerComponent({
    clientProps,
    Component: logout.Button,
    Fallback: Logout,
    importMap: payload.importMap,
    serverProps,
  });
  const settingsMenuItems = Array.isArray(settingsMenu)
    ? settingsMenu.map((item, index) =>
        render(item, `settings-menu-item-${index}`),
      )
    : [];

  return (
    <NavWrapper baseClass="nav">
      {render(beforeNav)}
      <nav className="nav__wrap">
        {render(beforeNavLinks)}
        <AdminNavGroups
          groups={groups}
          preferredOpenGroup={preferredOpenGroup}
        />
        {render(afterNavLinks)}
        <div className="nav__controls">
          <SettingsMenuButton settingsMenu={settingsMenuItems} />
          {LogoutComponent}
        </div>
      </nav>
      {render(afterNav)}
      <div className="nav__header">
        <div className="nav__header-content">
          <NavHamburger baseClass="nav" />
        </div>
      </div>
    </NavWrapper>
  );
}

/** An `admin.group` resolved for the admin's language (`false` for a child). */
function translateGroup(
  group: false | Record<string, string> | string | undefined,
  i18n: ServerProps["i18n"],
): string | false | undefined {
  if (group === false || group === undefined || typeof group === "string") {
    return group;
  }
  return translateLabel(group, i18n);
}

/** A collection/global label resolved for the admin's current language. */
function translateLabel(
  label: LabelFunction | StaticLabel | undefined,
  i18n: ServerProps["i18n"],
): string {
  if (label === undefined) return "";
  if (typeof label === "string") return label;
  if (typeof label === "function") {
    return label({ i18n, t: i18n.t } as Parameters<LabelFunction>[0]);
  }
  return (
    label[i18n.language] ??
    label[i18n.fallbackLanguage] ??
    Object.values(label)[0] ??
    ""
  );
}

/** The signed-in user's `nav` preference (same lookup as Payload's DefaultNav). */
async function getNavPreferences(
  req: PayloadRequest | undefined,
): Promise<NavPreferences> {
  if (!req?.user?.collection) return null;
  const result = await req.payload.find({
    collection: "payload-preferences",
    depth: 0,
    limit: 1,
    pagination: false,
    req,
    where: {
      and: [
        { key: { equals: PREFERENCE_KEYS.NAV } },
        { "user.relationTo": { equals: req.user.collection } },
        { "user.value": { equals: req.user.id } },
      ],
    },
  });
  return (result.docs[0]?.value as NavPreferences | undefined) ?? null;
}
