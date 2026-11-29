"use client";

import type { ComponentProps } from "react";
import { ViewDescription } from "@payloadcms/ui";

import type { FamilyKey } from "~/lib/admin/families";
import { FAMILIES } from "~/lib/admin/families";
import { LinkTabs } from "./LinkTabs";

/**
 * Tabs that switch between the sibling lists of one family (Categories · Tag
 * Groups), under the page title.
 */
export function FamilyTabs({ family }: { family: FamilyKey }) {
  return <LinkTabs label="Related lists" tabs={[...FAMILIES[family]]} />;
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
