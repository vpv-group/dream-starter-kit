import "server-only";

import type { PayloadRequest, Where } from "payload";

import type { NavBadge, NavBadgeProvider } from "@acme/mod-kit/admin";

import { modNavBadges } from "~/mod/registry.admin-server.generated";
import { loadAlerts } from "./attention-server";
import { countAs, withTimeout } from "./provider-utils";

/**
 * Count pills for the /admin sidebar: work someone has to do (open reports,
 * comments waiting for approval, failed pushes, failed jobs, plus what
 * modules report), never totals.
 *
 * Every provider counts AS THE SIGNED-IN STAFF MEMBER (`overrideAccess:
 * false`), so nobody sees a number for records they can't open. A provider
 * that throws or takes longer than 1.5 seconds shows no pill and is logged;
 * the sidebar never waits on it. Results are cached per user for a minute.
 */
const CACHE_MS = 60_000;
const MAX_CACHED_USERS = 200;

const cache = new Map<string, { at: number; badges: NavBadge[] }>();

/** The kit's own counts. Each is skipped when the user can't read it. */
const coreBadges: NavBadgeProvider = async ({ req }) => {
  const sources: {
    collection: string;
    where: Where;
    tone: NavBadge["tone"];
  }[] = [
    {
      collection: "reports",
      where: { status: { equals: "open" } },
      tone: "error",
    },
    {
      collection: "comments",
      where: { status: { equals: "pending" } },
      tone: "warning",
    },
    {
      collection: "notifications",
      where: { status: { equals: "failed" } },
      tone: "error",
    },
    {
      collection: "payload-jobs",
      where: { hasError: { equals: true } },
      tone: "error",
    },
  ];
  const results = await Promise.allSettled(
    sources.map(async (source) => ({
      path: `/collections/${source.collection}`,
      count: await countAs(req, source.collection, source.where),
      tone: source.tone,
    })),
  );
  // A rejected count is "this user can't read it" (or it isn't installed).
  return results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
};

/** System › Updates: how many updates are waiting (from the alerts). */
const updatesBadge: NavBadgeProvider = async ({ req }) => {
  const updates = (await loadAlerts(req)).find(
    (alert) => alert.key === "core:updates",
  );
  return updates?.count ? [{ path: "/updates", count: updates.count }] : [];
};

export async function getNavBadges(
  req: PayloadRequest,
  disabledModules: Iterable<string>,
): Promise<NavBadge[]> {
  const userId = req.user?.id;
  if (userId === undefined) return [];
  const key = String(userId);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.badges;

  const disabled = new Set(disabledModules);
  const providers: [string, NavBadgeProvider][] = [
    ["core", coreBadges],
    ["updates", updatesBadge],
    ...Object.entries(modNavBadges).filter(([slug]) => !disabled.has(slug)),
  ];
  const settled = await Promise.allSettled(
    providers.map(([slug, provider]) =>
      withTimeout(provider({ req }), `[admin-badges] ${slug}`),
    ),
  );
  const badges = settled.flatMap((result, index) => {
    if (result.status === "fulfilled") return result.value;
    req.payload.logger.warn(
      `[admin-badges] ${providers[index]?.[0]}: ${String(result.reason)}`,
    );
    return [];
  });

  if (cache.size >= MAX_CACHED_USERS) cache.clear();
  cache.set(key, { at: Date.now(), badges });
  return badges;
}

/** Drop cached counts (after something that changes them; tests). */
export function resetNavBadges(): void {
  cache.clear();
}
