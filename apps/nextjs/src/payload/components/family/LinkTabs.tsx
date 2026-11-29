"use client";

import { usePathname } from "next/navigation";
import { Link, useConfig } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import "./family.css";

export interface LinkTab {
  label: string;
  /** Admin-relative path. */
  path: string;
  /** Force this tab on or off; by default it's on under its own path. */
  active?: boolean;
}

/**
 * A row of tabs that are links between pages (family tabs above sibling
 * lists, a module's Overview · lists · Settings). Styled with Payload's own
 * tab classes, so they match the tabs inside a document.
 */
export function LinkTabs({ tabs, label }: { tabs: LinkTab[]; label: string }) {
  const fullPathname = usePathname();
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const pathname = fullPathname.startsWith(adminRoute)
    ? fullPathname.slice(adminRoute.length) || "/"
    : fullPathname;
  return (
    <nav aria-label={label} className="kit-family-tabs">
      <div className="tabs-field__tabs-wrap">
        <div className="tabs-field__tabs">
          {tabs.map((tab) => {
            const active =
              tab.active ??
              (pathname === tab.path || pathname.startsWith(`${tab.path}/`));
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={[
                  "tabs-field__tab-button",
                  active && "tabs-field__tab-button--active",
                ]
                  .filter(Boolean)
                  .join(" ")}
                href={formatAdminURL({
                  adminRoute,
                  path: tab.path as `/${string}`,
                })}
                key={tab.path}
                prefetch={false}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
