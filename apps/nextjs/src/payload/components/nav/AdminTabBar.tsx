"use client";

import type { ReactNode } from "react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth, useConfig, useNav, useTheme } from "@payloadcms/ui";
import {
  IconFileText,
  IconHome,
  IconMenu2,
  IconSearch,
  IconSettings,
  IconUsers,
  IconX,
} from "@tabler/icons-react";

import styles from "~/components/glass-tab-bar.module.css";
import { AssistantMark } from "../assistant/AssistantToggle";
import {
  announcedReady,
  ASSISTANT_READY_EVENT,
  ASSISTANT_TOGGLE_EVENT,
} from "../assistant/events";

import "./admin-tab-bar.css";

interface Tab {
  key: string;
  label: string;
  href: string;
  icon: ReactNode;
  /** The sidebar section whose lists light this tab up. */
  group?: string;
}

/** Re-read the announced assistant whenever its header button announces it. */
function subscribeReady(onChange: () => void): () => void {
  window.addEventListener(ASSISTANT_READY_EVENT, onChange);
  return () => window.removeEventListener(ASSISTANT_READY_EVENT, onChange);
}

interface NavLink {
  label: string;
  href: string;
}

/**
 * The admin's bottom bar on phones, like Shopify's: Search on the left; a
 * Liquid Glass pill with Home, Content, People and ☰ (the sidebar as a
 * sheet); the assistant on the right when a module provides one. The
 * glass comes from the web app's tab bar (components/glass-tab-bar), tinted
 * with Payload's colors. Sections the person can't read are left out.
 * Search filters every link in the sidebar.
 *
 * A provider (`admin.components.providers`), so it stays put while pages
 * change. Hidden from 769px up, where the header and sidebar have room.
 */
export function AdminTabBar({ children }: { children?: ReactNode }) {
  const pathname = usePathname();
  const { config } = useConfig();
  const { permissions, user } = useAuth();
  const { navOpen, setNavOpen } = useNav();
  const { theme } = useTheme();
  const admin = config.routes.admin;

  // The assistant's round button, once its header button has announced it.
  const assistant = useSyncExternalStore(
    subscribeReady,
    announcedReady,
    () => null,
  );

  const tabs = useMemo<Tab[]>(() => {
    const canRead = (slug: string) =>
      (
        permissions?.collections as
          Record<string, { read?: boolean } | undefined> | undefined
      )?.[slug]?.read === true;
    // The section's main list (Posts, Users), else its first one the
    // person can read.
    const firstIn = (group: string, preferred: string) =>
      canRead(preferred)
        ? preferred
        : config.collections.find(
            (c) => c.admin.group === group && canRead(c.slug),
          )?.slug;
    const section = (
      key: string,
      group: string,
      preferred: string,
      icon: ReactNode,
    ): Tab | null => {
      const slug = firstIn(group, preferred);
      return slug
        ? {
            key,
            label: group,
            href: `${admin}/collections/${slug}`,
            icon,
            group,
          }
        : null;
    };
    return [
      { key: "home", label: "Home", href: admin, icon: <IconHome /> },
      section("content", "Content", "posts", <IconFileText />),
      section("people", "People", "users", <IconUsers />),
    ].filter((t): t is Tab => t !== null);
  }, [admin, config.collections, permissions]);

  const activeIndex = useMemo(() => {
    if (pathname === admin || pathname === `${admin}/`) return 0;
    const slug = /\/collections\/([^/]+)/.exec(pathname)?.[1];
    const group = config.collections.find((c) => c.slug === slug)?.admin.group;
    return tabs.findIndex((t) => t.group !== undefined && t.group === group);
  }, [admin, config.collections, pathname, tabs]);

  // The sliding selection behind the active tab (as the web app's bar).
  const tabRefs = useRef<(HTMLElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{
    x: number;
    width: number;
  } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = activeIndex >= 0 ? tabRefs.current[activeIndex] : null;
      setIndicator(el ? { x: el.offsetLeft, width: el.offsetWidth } : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [activeIndex, tabs.length]);

  // Search: the bar becomes a field over a sheet of the sidebar's links.
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [links, setLinks] = useState<NavLink[]>([]);
  const openSearch = () => {
    const seen = new Set<string>();
    const found: NavLink[] = [];
    document
      .querySelectorAll<HTMLAnchorElement>("aside.nav a[href]")
      .forEach((a) => {
        const href = a.getAttribute("href") ?? "";
        const label = a.textContent.trim();
        if (!label || !href.startsWith(admin) || seen.has(href)) return;
        seen.add(href);
        found.push({ label, href });
      });
    setLinks(found);
    setQuery("");
    setSearching(true);
  };
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
  };
  useEffect(() => {
    if (!searching) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSearch();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [searching]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? links.filter((l) => l.label.toLowerCase().includes(q)) : links;
  }, [links, query]);

  if (!user) return <>{children}</>;

  // Payload's admin marks dark mode on <html data-theme>; the glass styles
  // read `.dark` and the brand's --primary, so map both here.
  const scope = theme === "dark" ? "dark kit-admin-tabbar" : "kit-admin-tabbar";
  const tint = {
    "--primary": "var(--theme-success-500)",
  } as React.CSSProperties;

  const assistantButton = assistant ? (
    <button
      aria-label={assistant.label}
      className={`${styles.glass} ${styles.round} ${styles.roundAccent} kit-admin-tabbar__round`}
      onClick={() => window.dispatchEvent(new Event(ASSISTANT_TOGGLE_EVENT))}
      title={assistant.label}
      type="button"
    >
      <AssistantMark size={24} />
    </button>
  ) : null;

  return (
    <>
      {children}
      <div className={scope} style={tint}>
        {searching ? (
          <div className={styles.layer}>
            <div className={styles.scrim} onPointerDown={closeSearch} />
            <div
              aria-labelledby="kit-admin-search-title"
              aria-modal="false"
              className={styles.sheet}
              role="dialog"
            >
              <h2 className={styles.sheetTitle} id="kit-admin-search-title">
                {query.trim() ? "Results" : "All"}
              </h2>
              <ul className={styles.list} id="kit-admin-search-results">
                {results.length === 0 ? (
                  <li className={styles.empty}>No matches.</li>
                ) : (
                  results.map((l) => (
                    <li key={l.href}>
                      <Link
                        className={styles.row}
                        href={l.href}
                        onClick={closeSearch}
                        prefetch={false}
                      >
                        {l.label}
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        ) : null}

        <nav
          aria-label="Admin"
          className={`${styles.root} kit-admin-tabbar__bar`}
        >
          {navOpen ? (
            // The sidebar is open as a sheet: Settings and close, as Shopify.
            <>
              <Link
                className={`${styles.glass} kit-admin-tabbar__pill`}
                href={`${admin}/settings`}
                onClick={() => setNavOpen(false)}
                prefetch={false}
              >
                <IconSettings aria-hidden />
                <span>Settings</span>
              </Link>
              <button
                aria-label="Close Menu"
                className={`${styles.glass} ${styles.round} kit-admin-tabbar__round`}
                onClick={() => setNavOpen(false)}
                type="button"
              >
                <IconX aria-hidden />
              </button>
            </>
          ) : searching ? (
            <div className={`${styles.glass} ${styles.field}`} role="search">
              <IconSearch aria-hidden />
              <input
                aria-controls="kit-admin-search-results"
                aria-label="Search the admin"
                autoComplete="off"
                autoFocus
                className={styles.input}
                enterKeyHint="go"
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                type="search"
                value={query}
              />
              <button
                aria-label="Close search"
                className={styles.clear}
                onClick={closeSearch}
                type="button"
              >
                <IconX aria-hidden />
              </button>
            </div>
          ) : (
            <>
              <button
                aria-label="Search"
                className={`${styles.glass} ${styles.round} kit-admin-tabbar__round`}
                onClick={openSearch}
                type="button"
              >
                <IconSearch aria-hidden />
              </button>
              <div
                className={`${styles.glass} ${styles.tabbar} kit-admin-tabbar__tabs`}
              >
                <span
                  aria-hidden
                  className={styles.indicator}
                  style={
                    indicator
                      ? {
                          width: indicator.width,
                          transform: `translateX(${indicator.x}px)`,
                        }
                      : { opacity: 0 }
                  }
                />
                {tabs.map((tab, i) => (
                  <Link
                    aria-current={i === activeIndex ? "page" : undefined}
                    aria-label={tab.label}
                    className={`${styles.tab} kit-admin-tabbar__tab`}
                    href={tab.href}
                    key={tab.key}
                    prefetch={false}
                    ref={(el) => {
                      tabRefs.current[i] = el;
                    }}
                  >
                    {tab.icon}
                  </Link>
                ))}
                <button
                  aria-label="Open Menu"
                  className={`${styles.tab} kit-admin-tabbar__tab`}
                  onClick={() => setNavOpen(true)}
                  type="button"
                >
                  <IconMenu2 aria-hidden />
                </button>
              </div>
              {assistantButton}
            </>
          )}
        </nav>
      </div>
    </>
  );
}
