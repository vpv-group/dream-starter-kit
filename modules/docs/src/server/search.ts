import type { BasePayload } from "payload";

import { lexicalToPlainText } from "./lexical-text";

export interface DocRow {
  id: number | string;
  title: string;
  slug: string;
  excerpt?: string | null;
  body?: unknown;
  category?: string | null;
}

/** A published page reduced to what search and Ask AI read. */
export interface IndexedDoc {
  title: string;
  slug: string;
  excerpt: string | null;
  category: string | null;
  text: string;
  hay: string;
}

export function indexDoc(d: DocRow): IndexedDoc {
  const text = lexicalToPlainText(d.body);
  const excerpt = d.excerpt ?? null;
  return {
    title: d.title,
    slug: d.slug,
    excerpt,
    category: d.category ?? null,
    text,
    hay: `${d.title}\n${excerpt ?? ""}\n${text}`.toLowerCase(),
  };
}

/** Keyword scorer over published docs (title/excerpt/body). The Phase-2 RAG
 * work swaps this for embeddings; the route contract stays. */
export function scoreDocs(query: string, docs: IndexedDoc[], k: number) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  return docs
    .map((d) => {
      const title = d.title.toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (title.includes(t)) score += 3;
        if (d.hay.includes(t)) score += 1;
      }
      return { doc: d, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((r) => r.doc);
}

const PAGE_SIZE = 100;
/** The index is rebuilt at most this often per server instance. */
export const INDEX_TTL_MS = 60_000;

let cache: { at: number; docs: IndexedDoc[] } | null = null;

/** Forget the cached index (tests, and a save in this same instance). */
export function resetDocsIndex(): void {
  cache = null;
}

/**
 * Every published page, read a page of rows at a time (no cap) and kept as
 * plain text for a minute, so a burst of searches reads the database once.
 * Another instance sees an edit within the TTL.
 */
export async function loadDocsIndex(
  payload: BasePayload,
  now: number = Date.now(),
): Promise<IndexedDoc[]> {
  if (cache && now - cache.at < INDEX_TTL_MS) return cache.docs;
  const docs: IndexedDoc[] = [];
  for (let page = 1; ; page++) {
    const res = await payload.find({
      collection: "mod-docs-pages",
      where: { _status: { equals: "published" } },
      limit: PAGE_SIZE,
      page,
      depth: 0,
      sort: "id",
    });
    for (const d of res.docs) docs.push(indexDoc(d));
    if (!res.hasNextPage) break;
  }
  cache = { at: now, docs };
  return docs;
}
