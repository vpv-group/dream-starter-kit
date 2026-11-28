import "server-only";

import type { NavBadgeProvider } from "@acme/mod-kit/admin";

/**
 * Billing's server-only additions to the /admin (manifest `admin.*`).
 *
 * `navBadges`: past-due subscriptions as a count on Commerce › Subscriptions.
 * Counted as the signed-in staff member, so the number never covers rows they
 * couldn't open.
 */
export const navBadges: NavBadgeProvider = async ({ req }) => {
  const { totalDocs } = await req.payload.count({
    collection: "mod-billing-subscriptions",
    where: { status: { equals: "past_due" } },
    overrideAccess: false,
    req,
  });
  return [
    {
      path: "/collections/mod-billing-subscriptions",
      count: totalDocs,
      tone: "warning",
    },
  ];
};
