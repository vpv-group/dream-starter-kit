"use client";

import type { ComponentProps } from "react";
import { usePathname } from "next/navigation";
import { Link, useConfig, ViewDescription } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import type { FamilyKey } from "~/lib/admin/families";
import { FAMILIES, isFamilyMemberActive } from "~/lib/admin/families";

import "./family.css";

/**
 * Tabs that switch between the sibling lists of one family (Categories · Tag
 * Groups), under the page title. Styled with Payload's own tab classes, so
 * they match the tabs inside a document.
 */
export function FamilyTabs({ family }: { family: FamilyKey }) {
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
    <nav aria-label="Related lists" className="kit-family-tabs">
      <div className="tabs-field__tabs-wrap">
        <div className="tabs-field__tabs">
          {FAMILIES[family].map((member) => {
            const active = isFamilyMemberActive(member, pathname);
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
                  path: member.path as `/${string}`,
                })}
                key={member.path}
                prefetch={false}
              >
                {member.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

/**
 * A list view's description slot (`admin.components.Description`) for a
 * family member: the collection's description, then the family's tabs.
 */
export function FamilyListDescription({
  description,
  family,
}: {
  description?: ComponentProps<typeof ViewDescription>["description"];
  family: FamilyKey;
}) {
  return (
    <>
      {description ? <ViewDescription description={description} /> : null}
      <FamilyTabs family={family} />
    </>
  );
}
