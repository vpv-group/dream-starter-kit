import "server-only";

import type { PayloadRequest } from "payload";

import type { NavBadge, NavBadgeProvider } from "@acme/mod-kit/admin";

import { modNavBadges } from "~/mod/registry.admin-server.generated";

/**
 * Count pills for the /admin sidebar: work someone has to do (open reports,
 * failed pushes, failed jobs, plus what modules report), never totals.
 *
 * Every provider counts AS THE SIGNED-IN STAFF MEMBER (`overrideAccess:
 * false`), so nobody sees a number for records they can't open. A provider
 * that throws or takes longer than `TIMEOUT_MS` shows no pill and is logged;
 * the sidebar never waits on it. Results are cached per user for a minute.
 */
const CACHE_MS = 60_000;
const TIMEOUT_MS = 1_500;
const MAX_CACHED_USERS = 200;

const cache = new Map<string, { at: number; badges: NavBadge[] }>();

async function count(
  req: PayloadRequest,
  collection: string,
  where: Record<string, unknown>,
): Promise<number> {
  const { totalDocs } = await req.payload.count({
    // Counted by slug so a collection that isn't installed is simply skipped.
    collection: collection as Parameters<
      typeof req.payload.count
    >[0]["collection"],
    where: where as Parameters<typeof req.payload.count>[0]["where"],
    overrideAccess: false,
    req,
  });
  return totalDocs;
}

/** The kit's own counts. Each is skipped when the user can't read it. */
const coreBadges: NavBadgeProvider = async ({ req }) => {
  const sources: {
    collection: string;
    where: Record<string, unknown>;
    tone: NavBadge["tone"];
  }[] = [
    {
      collection: "reports",
      where: { status: { equals: "open" } },
      tone: "error",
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
      count: await count(req, source.collection, source.where),
      tone: source.tone,
    })),
  );
  // A rejected count is "this user can't read it" (or it isn't installed).
  return results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
};

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} took longer than ${TIMEOUT_MS} ms`)),
      TIMEOUT_MS,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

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
