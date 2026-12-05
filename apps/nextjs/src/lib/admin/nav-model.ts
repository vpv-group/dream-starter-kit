import type { AdminNavPlacement, AdminSection } from "@acme/mod-kit";
import type { PermissionMap } from "@acme/mod-kit/permissions";
import { ADMIN_SECTIONS } from "@acme/mod-kit";

import { defaultPermissions, seesGroup, seesPath } from "./role-visibility";

/**
 * The /admin sidebar as data (docs/design/admin-navigation/PLAN.md §5, §17).
 *
 * Pure: `AdminNav` gathers the inputs (what the user may see, which modules
 * are installed and enabled, the count pills) and renders what this returns.
 */

export type NavTone = "default" | "warning" | "error";
export type NavZone = "main" | "modules" | "settings";

export interface NavBadge {
  count: number;
  tone: NavTone;
}

/** A collection or global the signed-in user may read. */
export interface NavEntity {
  type: "collection" | "global";
  slug: string;
  label: string;
  /** Its `admin.group`: `false` for a child (no link of its own). */
  group: string | false | undefined;
  /** Its `admin.custom` placement (`inSection()` / `childOf()` / module). */
  placement: AdminNavPlacement;
}

/** An installed module (the generated `modAdminNav`). */
export interface NavModule {
  slug: string;
  name: string;
  section: AdminSection | "module";
  ownsSection: boolean;
  hasSettings: boolean;
}

/** A link that isn't a collection or global (a custom view). */
export interface NavLink {
  id: string;
  label: string;
  /** Admin-relative path, e.g. `/updates`. */
  path: string;
  section: AdminSection;
  order: number;
}

export interface NavItem {
  id: string;
  label: string;
  /** Admin-relative path. */
  path: string;
  /** Paths under which this link is the active one (its own and its children's). */
  match: string[];
  /** Paths inside `match` that belong to another link (a module's own Overview). */
  except?: string[];
  badge?: NavBadge;
}

export interface NavGroup {
  /** Stable key (`content`, `module:chat`), used for the open/closed preference. */
  key: string;
  label: string;
  zone: NavZone;
  items: NavItem[];
  /** The sum of the items' counts, in the most urgent tone among them. */
  badge?: NavBadge;
  /** A module's group this person pinned: listed first, under "Pinned". */
  pinned?: boolean;
}

export interface NavModelInput {
  entities: NavEntity[];
  modules: NavModule[];
  links: NavLink[];
  disabledModules: Iterable<string>;
  badges: { path: string; count: number; tone?: NavTone }[];
  /** Admins get the modules' settings links. */
  isAdmin: boolean;
  /**
   * The person's permission map (Roles & Permissions): the sidebar keeps to
   * the sections and links their role works in
   * (`lib/admin/role-visibility.ts`). Defaults to an admin's (everything).
   */
  permissions?: PermissionMap;
  /**
   * Custom-view paths that belong to a link, by its collection or global
   * slug (`NAV_EXTRA_PATHS`): the link stays active on them.
   */
  extraPaths?: Record<string, string[]>;
  /**
   * Module slugs this person pinned, in pin order (their `nav-pins`
   * preference). A pin for a module with no group here is ignored.
   */
  pinned?: string[];
}

/** The preference key a person's pinned module groups are stored under. */
export const NAV_PINS_PREFERENCE_KEY = "nav-pins";

const TONE_RANK: Record<NavTone, number> = { default: 0, warning: 1, error: 2 };

const entityPath = (entity: Pick<NavEntity, "type" | "slug">): string =>
  entity.type === "global"
    ? `/globals/${entity.slug}`
    : `/collections/${entity.slug}`;

/** Where a module's settings page lives. */
export const moduleSettingsPath = (slug: string): string =>
  `/module-settings/${slug}`;

interface Draft extends NavItem {
  order: number;
}

interface DraftGroup {
  key: string;
  label: string;
  zone: NavZone;
  order: number;
  items: Draft[];
}

function sectionLabelToKey(label: string): AdminSection | undefined {
  return (Object.keys(ADMIN_SECTIONS) as AdminSection[]).find(
    (key) => ADMIN_SECTIONS[key].label === label,
  );
}

export function buildNavModel(input: NavModelInput): NavGroup[] {
  const disabled = new Set(input.disabledModules);
  const modules = new Map(input.modules.map((m) => [m.slug, m]));
  const groups = new Map<string, DraftGroup>();

  const sectionGroup = (section: AdminSection): DraftGroup => {
    const meta = ADMIN_SECTIONS[section];
    let group = groups.get(section);
    if (!group) {
      group = {
        key: section,
        label: meta.label,
        zone: meta.zone,
        order: meta.order,
        items: [],
      };
      groups.set(section, group);
    }
    return group;
  };
  const moduleGroup = (slug: string): DraftGroup => {
    const key = `module:${slug}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: modules.get(slug)?.name ?? slug,
        zone: "modules",
        order: 0,
        items: [],
      };
      groups.set(key, group);
    }
    return group;
  };
  // A group label the kit doesn't know (a plugin's, or an app collection that
  // hasn't been placed yet): shown after the kit's sections, never dropped.
  const otherGroup = (label: string): DraftGroup => {
    const key = `group:${label}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, label, zone: "main", order: 500, items: [] };
      groups.set(key, group);
    }
    return group;
  };

  const visible = input.entities.filter(
    (e) => !(e.placement.modSlug && disabled.has(e.placement.modSlug)),
  );

  // Children keep their parent's link active.
  const childPaths = new Map<string, string[]>();
  for (const entity of visible) {
    const parent = entity.placement.navParent;
    if (!parent) continue;
    childPaths.set(parent, [
      ...(childPaths.get(parent) ?? []),
      entityPath(entity),
    ]);
  }

  for (const entity of visible) {
    if (entity.group === false || entity.placement.navParent) continue;
    const { navSection, navModule, navOrder } = entity.placement;
    const fromLabel =
      typeof entity.group === "string"
        ? sectionLabelToKey(entity.group)
        : undefined;
    const group = navSection
      ? sectionGroup(navSection)
      : navModule
        ? moduleGroup(navModule)
        : fromLabel
          ? sectionGroup(fromLabel)
          : otherGroup(
              typeof entity.group === "string" ? entity.group : "Other",
            );
    const path = entityPath(entity);
    group.items.push({
      id:
        entity.type === "global"
          ? `nav-global-${entity.slug}`
          : `nav-${entity.slug}`,
      label: entity.label,
      path,
      match: [
        path,
        ...(childPaths.get(entity.slug) ?? []),
        ...(input.extraPaths?.[entity.slug] ?? []),
      ],
      order: navOrder ?? 100,
    });
  }

  for (const link of input.links) {
    sectionGroup(link.section).items.push({
      id: link.id,
      label: link.label,
      path: link.path,
      match: [link.path],
      order: link.order,
    });
  }

  if (input.isAdmin) {
    for (const mod of input.modules) {
      if (!mod.hasSettings || disabled.has(mod.slug)) continue;
      const path = moduleSettingsPath(mod.slug);
      if (mod.section !== "module") {
        // Only the module that owns a section links its settings there.
        if (!mod.ownsSection) continue;
        sectionGroup(mod.section).items.push({
          id: `nav-settings-${mod.slug}`,
          label: `${mod.name} Settings`,
          path,
          match: [path],
          order: 990,
        });
      } else if (groups.has(`module:${mod.slug}`)) {
        // A module with its own group ends it with Settings. One with nothing
        // else to show gets no group: its settings are under System › Modules.
        moduleGroup(mod.slug).items.push({
          id: `nav-settings-${mod.slug}`,
          label: "Settings",
          path,
          match: [path],
          order: 999,
        });
      }
    }
  }

  const badgeByPath = new Map<string, NavBadge>();
  for (const badge of input.badges) {
    if (badge.count > 0) {
      badgeByPath.set(badge.path, {
        count: badge.count,
        tone: badge.tone ?? "default",
      });
    }
  }

  // A module's own group starts with its page (Overview). System › Modules
  // covers every module's page except those.
  const overviewPaths: string[] = [];
  for (const group of groups.values()) {
    if (!group.key.startsWith("module:") || group.items.length === 0) continue;
    const slug = group.key.slice("module:".length);
    const path = `/modules/${slug}`;
    overviewPaths.push(path);
    group.items.push({
      id: `nav-overview-${slug}`,
      label: "Overview",
      path,
      match: [path],
      order: -1,
    });
  }
  for (const group of groups.values()) {
    for (const item of group.items) {
      if (item.id === "nav-kit-modules") item.except = overviewPaths;
    }
  }

  const zoneRank: Record<NavZone, number> = {
    main: 0,
    modules: 1,
    settings: 2,
  };
  // Pinned module groups first, in pin order; the rest by name.
  const pins = input.pinned ?? [];
  const pinRank = (group: DraftGroup): number => {
    const index = group.key.startsWith("module:")
      ? pins.indexOf(group.key.slice("module:".length))
      : -1;
    return index === -1 ? pins.length : index;
  };
  const perms = input.permissions ?? defaultPermissions("admin");
  for (const group of groups.values()) {
    group.items = group.items.filter((item) => seesPath(perms, item.path));
  }
  return [...groups.values()]
    .filter((group) => group.items.length > 0 && seesGroup(perms, group.key))
    .sort(
      (a, b) =>
        zoneRank[a.zone] - zoneRank[b.zone] ||
        a.order - b.order ||
        pinRank(a) - pinRank(b) ||
        a.label.localeCompare(b.label),
    )
    .map((group) => {
      const items = [...group.items]
        .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
        .map(({ order: _order, ...item }): NavItem => {
          const badge = badgeByPath.get(item.path);
          return badge ? { ...item, badge } : item;
        });
      const counted = items.flatMap((item) => (item.badge ? [item.badge] : []));
      const badge: NavBadge | undefined =
        counted.length > 0
          ? {
              count: counted.reduce((sum, b) => sum + b.count, 0),
              tone: counted.reduce<NavTone>(
                (tone, b) =>
                  TONE_RANK[b.tone] > TONE_RANK[tone] ? b.tone : tone,
                "default",
              ),
            }
          : undefined;
      return {
        key: group.key,
        label: group.label,
        zone: group.zone,
        items,
        ...(badge ? { badge } : {}),
        ...(pinRank(group) < pins.length ? { pinned: true } : {}),
      };
    });
}

/** Is `pathname` (admin-relative) on this item's page or one of its children's? */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
  const under = (path: string) =>
    pathname === path || pathname.startsWith(`${path}/`);
  return item.match.some(under) && !(item.except ?? []).some(under);
}

/** `99+` above 99. */
export function formatBadgeCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}
