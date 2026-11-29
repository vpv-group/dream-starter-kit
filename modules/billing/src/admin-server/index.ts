import "server-only";

import type { PayloadRequest, Where } from "payload";

import type {
  AttentionProvider,
  HomeCardProvider,
  HomeStatsProvider,
  ListStatsProvider,
  NavBadgeProvider,
  SetupStepProvider,
} from "@acme/mod-kit/admin";

import { resolveWebProvider } from "../server/core/providers";

/**
 * Billing's server-only additions to the /admin (manifest `admin.*`): the
 * past-due count pill, its alerts, its setup steps, and the numbers behind
 * its tiles and card on Home.
 *
 * Everything is counted as the signed-in staff member (`overrideAccess:
 * false`), so nobody sees a number for rows they couldn't open.
 */
const SUBSCRIPTIONS = "mod-billing-subscriptions";
const PLANS = "mod-billing-plans";
const SUBSCRIPTIONS_PATH = `/collections/${SUBSCRIPTIONS}`;
const PLANS_PATH = `/collections/${PLANS}`;
const SETTINGS_PATH = "/module-settings/billing";

/** A subscription that is paying or about to. */
const ACTIVE: Where = { status: { in: ["active", "trialing"] } };

async function count(
  req: PayloadRequest,
  collection: typeof SUBSCRIPTIONS | typeof PLANS,
  where: Where,
): Promise<number> {
  const { totalDocs } = await req.payload.count({
    collection,
    where,
    overrideAccess: false,
    req,
  });
  return totalDocs;
}

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export const navBadges: NavBadgeProvider = async ({ req }) => [
  {
    path: SUBSCRIPTIONS_PATH,
    count: await count(req, SUBSCRIPTIONS, { status: { equals: "past_due" } }),
    tone: "warning",
  },
];

export const attention: AttentionProvider = async ({ req }) => {
  const [pastDue, syncErrors] = await Promise.all([
    count(req, SUBSCRIPTIONS, { status: { equals: "past_due" } }),
    count(req, PLANS, { syncStatus: { equals: "error" } }),
  ]);
  return [
    ...(pastDue > 0
      ? [
          {
            id: "past-due",
            severity: "warning" as const,
            title: `${plural(pastDue, "subscription is", "subscriptions are")} past due`,
            description:
              "The last payment failed. Members keep access until the provider stops retrying.",
            count: pastDue,
            shortLabel: "Past-Due Subscriptions",
            href: `${SUBSCRIPTIONS_PATH}?where[status][equals]=past_due`,
            actionLabel: "Review",
          },
        ]
      : []),
    ...(syncErrors > 0
      ? [
          {
            id: "catalog-sync",
            severity: "warning" as const,
            title: `${plural(syncErrors, "plan", "plans")} didn't sync to your payment provider`,
            description:
              "Checkout uses the last synced price until the plan syncs again.",
            count: syncErrors,
            shortLabel: "Plans Not Synced",
            href: `${PLANS_PATH}?where[syncStatus][equals]=error`,
            actionLabel: "Fix",
          },
        ]
      : []),
  ];
};

export const setupSteps: SetupStepProvider = async ({ req }) => {
  const [provider, plans] = await Promise.all([
    resolveWebProvider().catch(() => null),
    count(req, PLANS, { active: { equals: true } }).catch(() => 0),
  ]);
  return [
    {
      id: "connect-payments",
      title: "Connect Stripe",
      done: provider !== null,
      href: SETTINGS_PATH,
      actionLabel: "Connect",
      order: 50,
    },
    {
      id: "create-plan",
      title: "Create a plan",
      done: plans > 0,
      href: `${PLANS_PATH}/create`,
      actionLabel: "Create",
      order: 60,
    },
  ];
};

const MONTHS_PER: Record<string, number> = {
  day: 1 / 30.4375,
  week: 7 / 30.4375,
  month: 1,
  year: 12,
};

/**
 * Recurring revenue per month, from each recurring plan's price and how many
 * active subscriptions it has. One count per plan, so it stays cheap however
 * many subscriptions there are. Coupons and taxes aren't known here, so this
 * is the list-price figure. Summed per currency; the largest is shown.
 */
async function monthlyRevenue(
  req: PayloadRequest,
): Promise<{ amount: number; currency: string; others: number } | null> {
  const { docs: plans } = await req.payload.find({
    collection: PLANS,
    where: { pricingType: { equals: "recurring" } },
    depth: 0,
    limit: 100,
    pagination: false,
    overrideAccess: false,
    req,
    select: {
      unitAmount: true,
      currency: true,
      interval: true,
      intervalCount: true,
    },
  });
  const byCurrency = new Map<string, number>();
  await Promise.all(
    plans.map(async (plan) => {
      const subscribers = await count(req, SUBSCRIPTIONS, {
        and: [{ status: { equals: "active" } }, { plan: { equals: plan.id } }],
      });
      if (subscribers === 0) return;
      const months =
        (MONTHS_PER[plan.interval ?? "month"] ?? 1) * (plan.intervalCount ?? 1);
      const currency = plan.currency.toLowerCase();
      byCurrency.set(
        currency,
        (byCurrency.get(currency) ?? 0) +
          (subscribers * plan.unitAmount) / months,
      );
    }),
  );
  const ranked = [...byCurrency.entries()].sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  if (!top) return { amount: 0, currency: "usd", others: 0 };
  return { amount: top[1], currency: top[0], others: ranked.length - 1 };
}

function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(cents / 100);
  } catch {
    return `${Math.round(cents / 100).toLocaleString("en-US")} ${currency.toUpperCase()}`;
  }
}

export const homeStats: HomeStatsProvider = async ({ req }) => {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [active, recent, revenue] = await Promise.all([
    count(req, SUBSCRIPTIONS, ACTIVE),
    count(req, SUBSCRIPTIONS, {
      and: [ACTIVE, { startedAt: { greater_than: weekAgo } }],
    }),
    monthlyRevenue(req),
  ]);
  return {
    subscriptions: {
      value: active.toLocaleString("en-US"),
      note:
        recent > 0 ? `+${recent.toLocaleString("en-US")} in 7 days` : undefined,
      href: SUBSCRIPTIONS_PATH,
    },
    ...(revenue
      ? {
          revenue: {
            value: money(revenue.amount, revenue.currency),
            note:
              revenue.others > 0
                ? `Plus ${plural(revenue.others, "other currency", "other currencies")}`
                : "At list prices",
            href: SUBSCRIPTIONS_PATH,
          },
        }
      : {}),
  };
};

export const homeCard: HomeCardProvider = async ({ req }) => {
  const [plans, active, pastDue, provider] = await Promise.all([
    count(req, PLANS, { active: { equals: true } }),
    count(req, SUBSCRIPTIONS, ACTIVE),
    count(req, SUBSCRIPTIONS, { status: { equals: "past_due" } }),
    resolveWebProvider().catch(() => null),
  ]);
  return {
    lines: [
      {
        text: `${plural(plans, "plan", "plans")} · ${active.toLocaleString("en-US")} active`,
      },
      ...(pastDue > 0
        ? [
            {
              text: `${plural(pastDue, "subscription", "subscriptions")} past due`,
              tone: "warning" as const,
            },
          ]
        : []),
      provider
        ? { text: "Payments connected", tone: "success" as const }
        : { text: "No payment provider connected", tone: "warning" as const },
    ],
    href: SETTINGS_PATH,
    actionLabel: "Billing Settings",
  };
};

/** Above Commerce › Subscriptions: where the subscriptions stand. */
export const listStats: ListStatsProvider = async ({ req }) => {
  const slices: { label: string; where: Where; filter: string }[] = [
    {
      label: "Active",
      where: { status: { equals: "active" } },
      filter: "where[status][equals]=active",
    },
    {
      label: "Trialing",
      where: { status: { equals: "trialing" } },
      filter: "where[status][equals]=trialing",
    },
    {
      label: "Canceling",
      where: {
        and: [
          { status: { equals: "active" } },
          { cancelAtPeriodEnd: { equals: true } },
        ],
      },
      filter:
        "where[and][0][status][equals]=active&where[and][1][cancelAtPeriodEnd][equals]=true",
    },
    {
      label: "Past Due",
      where: { status: { equals: "past_due" } },
      filter: "where[status][equals]=past_due",
    },
  ];
  const counts = await Promise.all(
    slices.map((slice) => count(req, SUBSCRIPTIONS, slice.where)),
  );
  return {
    [SUBSCRIPTIONS]: slices.map((slice, index) => ({
      label: slice.label,
      value: (counts[index] ?? 0).toLocaleString("en-US"),
      filter: slice.filter,
    })),
  };
};
