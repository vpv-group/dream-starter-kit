import "server-only";

import config from "@payload-config";
import { getPayload } from "payload";

import type { ModDocsPage } from "@acme/cms";

export interface DocNavItem {
  title: string;
  slug: string;
  order: number;
}
export interface DocNavGroup {
  category: string;
  items: DocNavItem[];
}

/** Published docs grouped by category, ordered — drives the sidebar + prev/next. */
export async function getDocsNav(): Promise<DocNavGroup[]> {
  const payload = await getPayload({ config });
  const res = await payload.find({
    collection: "mod-docs-pages",
    where: { _status: { equals: "published" } },
    pagination: false,
    depth: 0,
    sort: "order",
    select: { title: true, slug: true, category: true, order: true },
  });
  const docs = res.docs;

  const groups = new Map<string, DocNavItem[]>();
  for (const d of docs) {
    const trimmed = d.category?.trim();
    const category = trimmed && trimmed.length > 0 ? trimmed : "Docs";
    const list = groups.get(category) ?? [];
    list.push({ title: d.title, slug: d.slug, order: d.order ?? 0 });
    groups.set(category, list);
  }
  return [...groups.entries()].map(([category, items]) => ({
    category,
    items: items.sort((a, b) => a.order - b.order),
  }));
}

export async function getDocPage(slug: string): Promise<ModDocsPage | null> {
  const payload = await getPayload({ config });
  const res = await payload.find({
    collection: "mod-docs-pages",
    where: { slug: { equals: slug } },
    limit: 1,
    // 1, not 0: loads the images, linked pages and relationships placed in
    // the body, which the renderer can't draw from an id alone.
    depth: 1,
  });
  return res.docs[0] ?? null;
}

/** Flat ordered list of {title, slug} for prev/next navigation. */
export function flattenNav(groups: DocNavGroup[]): DocNavItem[] {
  return groups.flatMap((g) => g.items);
}
