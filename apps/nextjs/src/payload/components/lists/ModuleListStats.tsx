import type { Payload, PayloadRequest, TypedUser } from "payload";
import { Link } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import type { ListStat } from "@acme/mod-kit/admin";

import { adminRequest, withTimeout } from "~/lib/admin/provider-utils";
import { isModuleEnabled } from "~/lib/mod/enabled";
import { modListStats } from "~/mod/registry.admin-server.generated";

import "./lists.css";

/**
 * A row of numbers above a module's list (`beforeListTable` on every module
 * collection): the module supplies them from `./admin-server` → `listStats`,
 * the kit draws them. Each number is a link that filters the list. Renders
 * nothing for a list with no numbers.
 */
export async function ModuleListStats(props: {
  req?: PayloadRequest;
  payload: Payload;
  user?: TypedUser | null;
  collectionSlug?: string;
  collectionConfig?: {
    slug?: string;
    admin?: { custom?: { modSlug?: string } };
  };
}) {
  const slug = props.collectionSlug ?? props.collectionConfig?.slug;
  if (!slug) return null;
  const collection = props.payload.config.collections.find(
    (c) => c.slug === slug,
  );
  const modSlug = (collection?.admin.custom as { modSlug?: string } | undefined)
    ?.modSlug;
  const provider = modSlug ? modListStats[modSlug] : undefined;
  if (!modSlug || !provider || !(await isModuleEnabled(modSlug))) return null;
  const req = await adminRequest(props);
  if (!req) return null;

  const byList: Record<string, ListStat[] | undefined> = await withTimeout(
    provider({ req }),
    `[admin-lists] ${modSlug}`,
  ).catch(() => ({}));
  const stats = byList[slug];
  if (!stats || stats.length === 0) return null;

  const listUrl = formatAdminURL({
    adminRoute: props.payload.config.routes.admin,
    path: `/collections/${slug}`,
  });
  return (
    <ul className="kit-list-stats">
      {stats.slice(0, 4).map((stat) => (
        <li key={stat.label}>
          <Link
            className="card kit-list-stat"
            href={stat.filter ? `${listUrl}?${stat.filter}` : listUrl}
            prefetch={false}
          >
            <span className="kit-list-stat__label">{stat.label}</span>
            <span className="kit-list-stat__value">{stat.value}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
