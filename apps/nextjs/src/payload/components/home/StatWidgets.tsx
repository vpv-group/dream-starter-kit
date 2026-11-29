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

/** Content that can be published, for "Published This Week". */
const PUBLISHED_COLLECTIONS = [
  "posts",
  "videos",
  "audio",
  "photos",
  "series",
  "events",
  "pages",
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
    PUBLISHED_COLLECTIONS.map((collection) =>
      countOrZero(req, collection, {
        and: [
          { _status: { equals: "published" } },
          { updatedAt: { greater_than: since } },
        ],
      }),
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
  ): Promise<Record<string, HomeStat>> => {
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
      return {};
    }
  },
);

/**
 * A module's number tile (manifest `admin.home.stats`): the kit draws it, the
 * module's `./admin-server` → `homeStats` supplies the value. Shows nothing
 * when the module is disabled, has no value yet, or the user isn't the
 * tile's audience.
 */
export async function ModuleStat({ req, widgetSlug }: WidgetServerProps) {
  const widget = modHomeWidgets.find(
    (w) => w.slug === widgetSlug && w.kind === "stat",
  );
  if (!widget) return null;
  if (widget.audience === "admin" && !isAdminUser(req.user)) return null;
  const stat = (await moduleStats(widget.module, req))[widget.id];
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
