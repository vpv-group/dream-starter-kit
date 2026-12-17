import "server-only";

import type { PayloadRequest, Where } from "payload";

import type { AttentionItem, AttentionProvider } from "@acme/mod-kit/admin";

import type { Alert, SnoozeState } from "./attention";
import { env } from "~/env";
import { latestConnectionCards } from "~/lib/admin/connections/run";
import { connectionAlerts } from "~/lib/admin/connections/types";
import { isCmsSeeded } from "~/lib/cms/seed-status";
import { siteTelemetryEnabled } from "~/lib/dream/site";
import { publicDomain, siteEnvironment } from "~/lib/dream/site-core";
import { disabledModuleSlugs } from "~/lib/mod/enabled";
import { loadOutdated } from "~/lib/mod/outdated";
import { outdatedCount, outdatedSummary } from "~/lib/mod/outdated-core";
import { getUpdates } from "~/lib/mod/updates";
import { getThemeSettings } from "~/lib/payload";
import { getSiteUrl } from "~/lib/site-url";
import { resolveAdminFonts } from "~/lib/theme/fonts";
import { buildAdminTheme } from "~/lib/theme/payload-theme";
import { modAttention } from "~/mod/registry.admin-server.generated";
import { modAdminNav } from "~/mod/registry.payload.generated";
import {
  ALERTS_PREFERENCE_KEY,
  dropStaleSuccess,
  sortAlerts,
  splitSnoozed,
  tagAlerts,
  visibleAlerts,
} from "./attention";
import {
  countAs,
  getAdminPreference,
  isAdminUser,
  withTimeout,
} from "./provider-utils";

/**
 * The signed-in staff member's alerts: the kit's own plus what enabled
 * modules report (`./admin-server` → `attention`). Every provider runs as
 * that user, in parallel, with a time limit; one that fails or is slow is
 * logged and skipped, never shown as an error. Cached per user for a minute.
 */
const CACHE_MS = 60_000;
const MAX_CACHED_USERS = 200;
/** The update check calls GitHub and meetdream.com: keep it for longer. */
const UPDATES_CACHE_MS = 10 * 60_000;

const cache = new Map<string, { at: number; alerts: Alert[] }>();
let outdatedCache: { at: number; count: number; summary: string } | null = null;

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Work waiting in the kit's own collections. Skipped when unreadable. */
async function queueAlerts(req: PayloadRequest): Promise<AttentionItem[]> {
  const queues: {
    id: string;
    collection: string;
    where: Where;
    /** The same filter, for the list the alert opens. */
    filter: string;
    audience: "admin" | "staff";
    shortLabel: string;
    title: (n: number) => string;
    description: string;
  }[] = [
    {
      id: "reports",
      collection: "reports",
      where: { status: { equals: "open" } },
      filter: "where[status][equals]=open",
      audience: "staff",
      shortLabel: "Reports",
      title: (n) => `${plural(n, "report is", "reports are")} open`,
      description: "Reported content stays visible until someone reviews it.",
    },
    {
      id: "comments-pending",
      collection: "comments",
      where: { status: { equals: "pending" } },
      filter: "where[status][equals]=pending",
      audience: "staff",
      shortLabel: "Comments to Approve",
      title: (n) =>
        `${plural(n, "comment is", "comments are")} waiting for approval`,
      description: "Members don't see a comment until someone approves it.",
    },
    {
      id: "push-failed",
      collection: "notifications",
      where: { status: { equals: "failed" } },
      filter: "where[status][equals]=failed",
      audience: "staff",
      shortLabel: "Failed Push Notifications",
      title: (n) =>
        `${plural(n, "push notification", "push notifications")} failed to send`,
      description: "Nobody received it. Open it to see why, then send again.",
    },
    {
      id: "jobs-failed",
      collection: "payload-jobs",
      where: { hasError: { equals: true } },
      filter: "where[hasError][equals]=true",
      audience: "admin",
      shortLabel: "Failed Jobs",
      title: (n) => `${plural(n, "background job", "background jobs")} failed`,
      description: "The work it was doing stopped part way.",
    },
  ];
  const settled = await Promise.allSettled(
    queues.map(async (queue): Promise<AttentionItem | null> => {
      const count = await countAs(req, queue.collection, queue.where);
      if (count === 0) return null;
      return {
        id: queue.id,
        severity: "warning",
        title: queue.title(count),
        description: queue.description,
        count,
        shortLabel: queue.shortLabel,
        href: `/collections/${queue.collection}?${queue.filter}`,
        actionLabel: "Review",
        audience: queue.audience,
      };
    }),
  );
  return settled.flatMap((r) =>
    r.status === "fulfilled" && r.value ? [r.value] : [],
  );
}

/**
 * Updates and the GitHub connection (admins; the same data as
 * /admin/updates). The connection is checked each time; which releases are
 * newer is kept for ten minutes, since it asks GitHub.
 */
async function updateAlerts(): Promise<AttentionItem[]> {
  const items: AttentionItem[] = [];
  const updates = await getUpdates();
  if (updates.status === "ok" && !updates.connected) {
    items.push({
      id: "github",
      severity: "info",
      title: "Connect GitHub to get updates",
      description:
        "The starter kit and your modules then keep themselves up to date.",
      href: "/connections#github",
      actionLabel: "Connect",
    });
  }
  if (!outdatedCache || Date.now() - outdatedCache.at >= UPDATES_CACHE_MS) {
    const outdated = await loadOutdated();
    outdatedCache = {
      at: Date.now(),
      count: outdatedCount(outdated),
      summary: outdatedSummary(outdated),
    };
  }
  const { count, summary } = outdatedCache;
  if (count > 0) {
    items.push({
      id: "updates",
      severity: "info",
      title: `${plural(count, "update is", "updates are")} available`,
      description: `${summary}.`,
      count,
      shortLabel: "Updates",
      href: "/updates",
      actionLabel: "Review",
    });
  }
  return items;
}

/** A theme mode the admin can't use because its text would be hard to read. */
async function themeAlerts(): Promise<AttentionItem[]> {
  const settings = await getThemeSettings();
  if (!settings) return [];
  if ((settings as { adminColors?: string | null }).adminColors === "payload") {
    return [];
  }
  const { modes } = buildAdminTheme(settings, resolveAdminFonts(settings));
  const failing = (["light", "dark"] as const).filter((m) => !modes[m].themed);
  if (failing.length === 0) return [];
  return [
    {
      id: "theme-contrast",
      severity: "info",
      title: `Your theme's ${failing.join(" and ")} colors are hard to read`,
      description:
        "The admin uses Payload's colors there instead. Your site and app aren't affected.",
      href: "/globals/theme-settings",
      actionLabel: "Review",
    },
  ];
}

/**
 * The free site license (admins): critical while a public site isn't
 * registered (no kit updates or modules), and a success banner for a day
 * after it registers. Nothing on localhost or with DREAM_TELEMETRY=off.
 */
async function licenseAlerts(req: PayloadRequest): Promise<AttentionItem[]> {
  if (!siteTelemetryEnabled()) return [];
  const site = (await req.payload.findGlobal({
    slug: "dream-site",
    depth: 0,
    overrideAccess: false,
    req,
  })) as { licenseKeyPrefix?: string | null; registeredAt?: string | null };
  if (site.licenseKeyPrefix) {
    return site.registeredAt
      ? [
          {
            id: "license",
            severity: "success",
            title: "This site is registered",
            description: "Kit updates and free modules are on.",
            href: "/globals/dream-site",
            actionLabel: "View",
            since: site.registeredAt,
          },
        ]
      : [];
  }
  if (!publicDomain(getSiteUrl())) return [];
  return [
    {
      id: "license",
      severity: "critical",
      title: "This site isn't registered",
      description:
        "Without a site license it gets no kit updates and can't install modules.",
      href: "/globals/dream-site",
      actionLabel: "Register",
    },
  ];
}

/** The CMS has none of the kit's starter content yet (admins). */
async function seedAlerts(req: PayloadRequest): Promise<AttentionItem[]> {
  if (await isCmsSeeded(req.payload)) return [];
  return [
    {
      id: "seed",
      severity: "critical",
      title: "Your site has no content yet",
      description:
        "Pages, navigation and settings start from the starter content. Set it up first.",
      // Home sends an unseeded site to the setup screen.
      href: "/",
      actionLabel: "Set Up",
    },
  ];
}

/**
 * Required connections that are missing or broken (admins), from
 * /admin/connections' own checks. It reads the last finished run and lets
 * one older than a minute refresh behind the response, so the alerts stay
 * fast; only with no recent run (a new server instance) does it wait for
 * one, briefly (latestConnectionCards). Nothing runs before the CMS is
 * seeded (the founder's first minutes in /cms-setup).
 */
async function connectionsAlerts(
  req: PayloadRequest,
): Promise<AttentionItem[]> {
  if (!(await isCmsSeeded(req.payload))) return [];
  const cards = await latestConnectionCards(req);
  if (!cards) return [];
  const environment = siteEnvironment({
    siteKind: env.DREAM_SITE_KIND ?? null,
    vercelEnv: env.VERCEL_ENV ?? null,
    domain: publicDomain(getSiteUrl()),
  });
  return connectionAlerts(cards, environment);
}

const coreAttention: AttentionProvider = async ({ req }) => {
  const admin = isAdminUser(req.user);
  const settled = await Promise.allSettled([
    queueAlerts(req),
    admin ? updateAlerts() : Promise.resolve([]),
    admin ? themeAlerts() : Promise.resolve([]),
    admin ? licenseAlerts(req) : Promise.resolve([]),
    admin ? seedAlerts(req) : Promise.resolve([]),
    admin ? connectionsAlerts(req) : Promise.resolve([]),
  ]);
  return settled.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
};

/** Every alert this user may see, most urgent first (snoozed ones included). */
export async function loadAlerts(req: PayloadRequest): Promise<Alert[]> {
  const userId = req.user?.id;
  if (userId === undefined) return [];
  const key = String(userId);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.alerts;

  const disabled = new Set(await disabledModuleSlugs());
  const names = new Map(modAdminNav.map((m) => [m.slug, m.name]));
  const providers: [string, string, AttentionProvider][] = [
    ["core", "Core", coreAttention],
    ...Object.entries(modAttention)
      .filter(([slug]) => !disabled.has(slug))
      .map(([slug, provider]): [string, string, AttentionProvider] => [
        slug,
        names.get(slug) ?? slug,
        provider,
      ]),
  ];
  const settled = await Promise.allSettled(
    providers.map(([slug, , provider]) =>
      // The kit's own includes the update check, which has its own cache.
      withTimeout(provider({ req }), `[admin-alerts] ${slug}`, 4_000),
    ),
  );
  const alerts = sortAlerts(
    dropStaleSuccess(
      visibleAlerts(
        settled.flatMap((result, index) => {
          const [slug, label] = providers[index] ?? ["", ""];
          if (result.status === "fulfilled") {
            return tagAlerts(slug, label, result.value);
          }
          req.payload.logger.warn(
            `[admin-alerts] ${slug}: ${String(result.reason)}`,
          );
          return [];
        }),
        isAdminUser(req.user),
      ),
    ),
  );

  if (cache.size >= MAX_CACHED_USERS) cache.clear();
  cache.set(key, { at: Date.now(), alerts });
  return alerts;
}

/** The user's alerts, split into the ones to show and the ones they snoozed. */
export async function getAlerts(
  req: PayloadRequest,
): Promise<{ active: Alert[]; snoozed: Alert[]; snoozeState: SnoozeState }> {
  const [alerts, stored] = await Promise.all([
    loadAlerts(req),
    getAdminPreference<{ snoozed?: SnoozeState }>(
      req,
      ALERTS_PREFERENCE_KEY,
    ).catch(() => null),
  ]);
  const snoozeState = stored?.snoozed ?? {};
  return { ...splitSnoozed(alerts, snoozeState), snoozeState };
}

/** Drop cached alerts (tests). */
export function resetAlerts(): void {
  cache.clear();
  outdatedCache = null;
}
