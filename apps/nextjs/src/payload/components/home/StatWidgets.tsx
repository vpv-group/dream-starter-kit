import type { PayloadRequest, WidgetServerProps } from "payload";
import { cache } from "react";

import type { HomeStat } from "@acme/mod-kit/admin";

import {
  countOrZero,
  isAdminUser,
  withTimeout,
} from "~/lib/admin/provider-utils";
import { isModuleEnabled } from "~/lib/mod/enabled";
import { modHomeStats } from "~/mod/registry.admin-server.generated";
import { modHomeWidgets } from "~/mod/registry.payload.generated";
import { adminHref, StatTile } from "./Widget";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const weekAgo = () => new Date(Date.now() - WEEK_MS).toISOString();
const number = (n: number) => n.toLocaleString("en-US");

/**
 * Content that can be published, for "Published This Week". Types with
 * drafts count what was published; Audio and Photos have no drafts, so
 * everything added counts.
 */
const PUBLISHED_COLLECTIONS: { slug: string; drafts: boolean }[] = [
  { slug: "posts", drafts: true },
  { slug: "videos", drafts: true },
  { slug: "audio", drafts: false },
  { slug: "photos", drafts: false },
  { slug: "series", drafts: true },
  { slug: "events", drafts: true },
  { slug: "pages", drafts: true },
];

/** Home → Members: everyone with an account, and how many joined this week. */
export async function MembersStat({ req }: WidgetServerProps) {
  if (!isAdminUser(req.user)) return null;
  const [total, recent] = await Promise.all([
    countOrZero(req, "users"),
    countOrZero(req, "users", { createdAt: { greater_than: weekAgo() } }),
  ]);
  return (
    <StatTile
      href={adminHref(req.payload.config.routes.admin, "/collections/users")}
      label="Members"
      note={recent > 0 ? `+${number(recent)} in 7 days` : undefined}
      value={number(total)}
    />
  );
}

/** Home → Published This Week, across the content the user can read. */
export async function PublishedStat({ req }: WidgetServerProps) {
  const since = weekAgo();
  const counts = await Promise.all(
    PUBLISHED_COLLECTIONS.map(({ slug, drafts }) =>
      countOrZero(
        req,
        slug,
        drafts
          ? {
              and: [
                { _status: { equals: "published" } },
                { updatedAt: { greater_than: since } },
              ],
            }
          : { createdAt: { greater_than: since } },
      ),
    ),
  );
  const total = counts.reduce((sum, n) => sum + n, 0);
  return (
    <StatTile
      label="Published This Week"
      note="Posts, media, events and pages"
      value={number(total)}
    />
  );
}

/** A module's tile values, read once per page however many tiles it has. */
const moduleStats = cache(
  async (
    module: string,
    req: PayloadRequest,
  ): Promise<Record<string, HomeStat> | "failed"> => {
    const provider = modHomeStats[module];
    if (!provider || !(await isModuleEnabled(module))) return {};
    try {
      return await withTimeout(
        provider({ req }),
        `[admin-home] ${module}`,
        3_000,
      );
    } catch (error) {
      req.payload.logger.warn(`[admin-home] ${module}: ${String(error)}`);
      return "failed";
    }
  },
);

/**
 * A module's number tile (manifest `admin.home.stats`): the kit draws it, the
 * module's `./admin-server` → `homeStats` supplies the value. Shows nothing
 * when the module is disabled, has no value yet, or the user isn't the
 * tile's audience; shows "—" when the module's provider failed.
 */
export async function ModuleStat({ req, widgetSlug }: WidgetServerProps) {
  const widget = modHomeWidgets.find(
    (w) => w.slug === widgetSlug && w.kind === "stat",
  );
  if (!widget) return null;
  if (widget.audience === "admin" && !isAdminUser(req.user)) return null;
  const stats = await moduleStats(widget.module, req);
  // The module didn't answer: say so on the tile rather than hide it.
  if (stats === "failed") {
    return (
      <StatTile label={widget.label} note="Couldn't load right now" value="—" />
    );
  }
  const stat = stats[widget.id];
  if (!stat) return null;
  return (
    <StatTile
      href={
        stat.href
          ? adminHref(req.payload.config.routes.admin, stat.href)
          : undefined
      }
      label={widget.label}
      note={stat.note}
      value={stat.value}
    />
  );
}
