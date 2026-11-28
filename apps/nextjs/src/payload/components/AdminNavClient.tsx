"use client";

import type { ReactNode } from "react";
import { Fragment, useState } from "react";
import { usePathname } from "next/navigation";
import {
  AnimateHeight,
  BrowseByFolderButton,
  ChevronIcon,
  GearIcon,
  Link,
  Pill,
  Popup,
  useConfig,
  useNav,
  usePreferences,
  useTranslation,
} from "@payloadcms/ui";
import { formatAdminURL, PREFERENCE_KEYS } from "payload/shared";

import type { NavBadge, NavGroup, NavItem } from "~/lib/admin/nav-model";
import { formatBadgeCount, isNavItemActive } from "~/lib/admin/nav-model";

import "./nav/nav.css";

const PILL_STYLE = {
  default: "light-gray",
  warning: "warning",
  error: "error",
} as const;

function CountPill({ badge, label }: { badge: NavBadge; label: string }) {
  return (
    <Pill
      aria-label={`${badge.count} in ${label}`}
      className="kit-nav__pill"
      pillStyle={PILL_STYLE[badge.tone]}
      size="small"
    >
      {formatBadgeCount(badge.count)}
    </Pill>
  );
}

/**
 * The admin sidebar's links (see AdminNav.tsx), from the nav model:
 *
 * - Home and Browse by Folder first, then the kit's sections, then the
 *   module groups this person pinned ("Pinned") and the rest ("Modules"),
 *   then Settings and System.
 * - The groups are an accordion: only one is open at a time. The group
 *   holding the current page is open on load (server-rendered, so nothing
 *   animates or flickers), and again whenever navigation lands in another
 *   group. A child page (a lesson) keeps its parent's link (Series) active.
 * - With no page in the nav active (Home, a custom view), the last group the
 *   user opened stays open, from the `nav` preference; before they've opened
 *   any, all are closed.
 * - A link with work waiting shows a count pill; a closed group shows the sum
 *   of its links' counts.
 *
 * Markup and class names mirror Payload's NavGroup / DefaultNavClient so the
 * stock nav styles apply unchanged.
 */
export function AdminNavGroups({
  groups,
  preferredOpenGroup,
}: {
  groups: NavGroup[];
  preferredOpenGroup: string | null;
}) {
  const fullPathname = usePathname();
  const {
    config: {
      admin: {
        routes: { browseByFolder: foldersRoute },
      },
      folders,
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const { setPreference } = usePreferences();
  const { navOpen } = useNav();

  // The path inside the admin (`/collections/posts`), `/` for Home.
  const pathname =
    fullPathname === adminRoute
      ? "/"
      : fullPathname.startsWith(`${adminRoute}/`)
        ? fullPathname.slice(adminRoute.length)
        : fullPathname;
  const hrefFor = (path: string) =>
    formatAdminURL({ adminRoute, path: path as `/${string}` });

  const activeGroup =
    groups.find((group) =>
      group.items.some((item) => isNavItemActive(item, pathname)),
    )?.key ?? null;

  const [openGroup, setOpenGroup] = useState<string | null>(
    activeGroup ?? preferredOpenGroup,
  );
  const [animate, setAnimate] = useState(false);

  // Navigating to a page in another group opens that group (and closes the
  // rest). Adjusting state during render, not in an effect, avoids a frame
  // with the wrong group open.
  const [lastActiveGroup, setLastActiveGroup] = useState(activeGroup);
  if (activeGroup !== lastActiveGroup) {
    setLastActiveGroup(activeGroup);
    if (activeGroup && activeGroup !== openGroup) {
      setAnimate(true);
      setOpenGroup(activeGroup);
    }
  }

  const toggle = (key: string) => {
    const next = openGroup === key ? null : key;
    setAnimate(true);
    setOpenGroup(next);
    // Keep Payload's `nav` preference in step, so Home reopens the group the
    // user last had open.
    void setPreference(
      PREFERENCE_KEYS.NAV,
      {
        groups: Object.fromEntries(
          groups.map((group) => [group.key, { open: group.key === next }]),
        ),
      },
      true,
    );
  };

  const renderItem = (item: NavItem) => {
    const active = isNavItemActive(item, pathname);
    const href = hrefFor(item.path);
    const content = (
      <>
        {active ? (
          <div className="nav__link-indicator kit-nav__marker" />
        ) : null}
        <span className="nav__link-label">{item.label}</span>
        {item.badge ? (
          <CountPill badge={item.badge} label={item.label} />
        ) : null}
      </>
    );
    const className = item.badge ? "nav__link kit-nav__link" : "nav__link";
    return pathname === item.path ? (
      <div aria-current="page" className={className} id={item.id} key={item.id}>
        {content}
      </div>
    ) : (
      <Link
        aria-current={active ? "page" : undefined}
        className={className}
        href={href}
        id={item.id}
        key={item.id}
        prefetch={false}
      >
        {content}
      </Link>
    );
  };

  const renderGroup = (group: NavGroup) => {
    const collapsed = openGroup !== group.key;
    return (
      <div
        className={["nav-group", collapsed && "nav-group--collapsed"]
          .filter(Boolean)
          .join(" ")}
        id={`nav-group-${group.key.replace(":", "-")}`}
        key={group.key}
      >
        <button
          aria-expanded={!collapsed}
          className={`nav-group__toggle nav-group__toggle--${collapsed ? "collapsed" : "open"}`}
          onClick={() => toggle(group.key)}
          tabIndex={navOpen ? 0 : -1}
          type="button"
        >
          <div className="nav-group__label">{group.label}</div>
          <div className="kit-nav__group-end">
            {/* Closed: the group carries its links' counts. Open: they do. */}
            {collapsed && group.badge ? (
              <CountPill badge={group.badge} label={group.label} />
            ) : null}
            <div className="nav-group__indicator">
              <ChevronIcon
                className="nav-group__indicator"
                direction={collapsed ? undefined : "up"}
              />
            </div>
          </div>
        </button>
        <AnimateHeight
          duration={animate ? 200 : 0}
          height={collapsed ? 0 : "auto"}
        >
          <div className="nav-group__content">
            {group.items.map(renderItem)}
          </div>
        </AnimateHeight>
      </div>
    );
  };

  const zone = (name: NavGroup["zone"]) =>
    groups.filter((group) => group.zone === name);
  // A person's pinned module groups come first, under their own label.
  const pinnedGroups = zone("modules").filter((group) => group.pinned);
  const otherModuleGroups = zone("modules").filter((group) => !group.pinned);
  const settingsGroups = zone("settings");
  const folderURL = formatAdminURL({ adminRoute, path: foldersRoute });
  const onHome = pathname === "/";

  return (
    <>
      {onHome ? (
        <div
          aria-current="page"
          className="nav__link kit-nav__home"
          id="nav-home"
        >
          <div className="nav__link-indicator kit-nav__marker" />
          <span className="nav__link-label">Home</span>
        </div>
      ) : (
        <Link
          className="nav__link kit-nav__home"
          href={hrefFor("/")}
          id="nav-home"
          prefetch={false}
        >
          <span className="nav__link-label">Home</span>
        </Link>
      )}
      {folders && folders.browseByFolder ? (
        <BrowseByFolderButton active={fullPathname.startsWith(folderURL)} />
      ) : null}
      {zone("main").map(renderGroup)}
      {pinnedGroups.length > 0 ? (
        <>
          <div className="kit-nav__zone-label">
            Pinned
            <span aria-hidden="true" className="kit-nav__zone-line" />
          </div>
          {pinnedGroups.map(renderGroup)}
        </>
      ) : null}
      {otherModuleGroups.length > 0 ? (
        <>
          <div className="kit-nav__zone-label">
            Modules
            <span aria-hidden="true" className="kit-nav__zone-line" />
          </div>
          {otherModuleGroups.map(renderGroup)}
        </>
      ) : null}
      {settingsGroups.length > 0 ? (
        <>
          <div aria-hidden="true" className="kit-nav__zone-rule" />
          {settingsGroups.map(renderGroup)}
        </>
      ) : null}
    </>
  );
}

/** Payload's settings-menu gear (not exported by @payloadcms/next). */
export function SettingsMenuButton({
  settingsMenu,
}: {
  settingsMenu: ReactNode[];
}) {
  const { t } = useTranslation();
  if (settingsMenu.length === 0) return null;
  return (
    <Popup
      button={<GearIcon ariaLabel={t("general:menu")} />}
      className="settings-menu-button"
      horizontalAlign="left"
      id="settings-menu"
      size="small"
      verticalAlign="bottom"
    >
      {settingsMenu.map((item, index) => (
        <Fragment key={`settings-menu-item-${index}`}>{item}</Fragment>
      ))}
    </Popup>
  );
}
