import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BasePayload } from "payload";
import { embed, embedMany, gateway } from "ai";

import type { Database } from "@acme/api";
import {
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
  isAiGatewayConfigured,
} from "@acme/config";

import type { ResolvedChatSettings } from "../settings";
import type { FieldLike, Passage, Viewer } from "./text";
import { isTestEnvironment } from "../../vendor/lib/constants";
import { gatewayPrivacyOptions } from "../settings";
import {
  buildKnowledgeBlock,
  chunkText,
  contentUrl,
  extractText,
  normalizeAccessLevel,
  splitByAccess,
} from "./text";

type Db = SupabaseClient<Database>;

/** Docs indexed per run (the cron runs every 5 minutes). */
const DOCS_PER_RUN = 25;
/** Documents considered per collection (newest first). */
const MAX_DOCS_PER_COLLECTION = 5000;

// --- Embeddings --------------------------------------------------------------

/**
 * Under Playwright (isTestEnvironment) a deterministic bag-of-words vector
 * stands in for the gateway, so the index and retrieval run without a key:
 * texts that share words land close together.
 */
function mockEmbedding(text: string): number[] {
  const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []) {
    let h = 2166136261;
    for (let i = 0; i < word.length; i++) {
      h ^= word.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const i = Math.abs(h) % EMBEDDING_DIMENSIONS;
    v[i] = (v[i] ?? 0) + 1;
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

export function knowledgeAvailable(): boolean {
  return isAiGatewayConfigured() || isTestEnvironment;
}

async function embedValues(
  values: string[],
  settings: ResolvedChatSettings,
): Promise<number[][]> {
  if (isTestEnvironment) return values.map(mockEmbedding);
  const { embeddings } = await embedMany({
    model: gateway.embeddingModel(DEFAULT_EMBEDDING_MODEL),
    values,
    providerOptions: gatewayPrivacyOptions(settings),
  });
  return embeddings;
}

async function embedQuery(
  value: string,
  settings: ResolvedChatSettings,
): Promise<number[]> {
  if (isTestEnvironment) return mockEmbedding(value);
  const { embedding } = await embed({
    model: gateway.embeddingModel(DEFAULT_EMBEDDING_MODEL),
    value,
    providerOptions: gatewayPrivacyOptions(settings),
  });
  return embedding;
}

// --- Indexer -----------------------------------------------------------------

export interface IndexReport {
  skipped?: "disabled" | "no-gateway-key";
  indexed: number;
  removed: number;
  pending: number;
  missingCollections: string[];
  errors: string[];
}

interface CollectionLike {
  config: {
    slug: string;
    versions?: { drafts?: unknown } | false;
    admin?: { useAsTitle?: string };
    flattenedFields: FieldLike[];
  };
}

function collectionOf(
  payload: BasePayload,
  slug: string,
): CollectionLike | null {
  const c = (payload.collections as Record<string, CollectionLike | undefined>)[
    slug
  ];
  return c ?? null;
}

interface FirstChunk {
  collection: string;
  doc_id: string;
  source_updated_at: string | null;
}

/** One row per indexed document (its first passage), paged past the REST row cap. */
async function firstChunks(db: Db): Promise<FirstChunk[]> {
  const rows: FirstChunk[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await db
      .from("mod_chat_content_chunks")
      .select("collection, doc_id, source_updated_at")
      .eq("chunk_index", 0)
      .order("id")
      .range(from, from + page - 1);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < page) return rows;
  }
}

function docTitle(doc: Record<string, unknown>, useAsTitle?: string): string {
  const candidates = [useAsTitle, "title", "name", "label"];
  for (const key of candidates) {
    const v = key ? doc[key] : undefined;
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return String(doc.id);
}

/**
 * One indexing pass: for every knowledge source, embed published documents
 * that are new or changed since they were indexed (up to DOCS_PER_RUN in
 * total), and drop passages of documents that were deleted, trashed or
 * unpublished. `full` re-embeds everything (Reindex on the module page).
 */
export async function indexKnowledge(opts: {
  payload: BasePayload;
  db: Db;
  settings: ResolvedChatSettings;
  full?: boolean;
  budget?: number;
}): Promise<IndexReport> {
  const { payload, db, settings, full = false } = opts;
  const report: IndexReport = {
    indexed: 0,
    removed: 0,
    pending: 0,
    missingCollections: [],
    errors: [],
  };
  if (!settings.knowledgeEnabled) return { ...report, skipped: "disabled" };
  if (!knowledgeAvailable()) return { ...report, skipped: "no-gateway-key" };

  let budget = opts.budget ?? DOCS_PER_RUN;
  const sourceSlugs = new Set(
    settings.knowledgeSources.map((s) => s.collection),
  );

  // Passages of collections no longer listed as sources.
  const indexedFirsts = await firstChunks(db);
  for (const slug of new Set(indexedFirsts.map((r) => r.collection))) {
    if (!sourceSlugs.has(slug)) {
      await db.from("mod_chat_content_chunks").delete().eq("collection", slug);
      report.removed += indexedFirsts.filter(
        (r) => r.collection === slug,
      ).length;
    }
  }

  for (const source of settings.knowledgeSources) {
    const collection = collectionOf(payload, source.collection);
    if (!collection) {
      report.missingCollections.push(source.collection);
      continue;
    }
    const drafts = Boolean(
      collection.config.versions && collection.config.versions.drafts,
    );
    try {
      const published = await payload.find({
        collection: source.collection as never,
        where: drafts ? { _status: { equals: "published" } } : undefined,
        sort: "-updatedAt",
        limit: MAX_DOCS_PER_COLLECTION,
        depth: 0,
        select: { updatedAt: true } as never,
        overrideAccess: true,
      });
      const live = new Map<string, string>();
      for (const d of published.docs as {
        id: string | number;
        updatedAt?: string;
      }[]) {
        live.set(String(d.id), d.updatedAt ?? "");
      }

      const indexedAt = new Map(
        indexedFirsts
          .filter((r) => r.collection === source.collection)
          .map((r) => [r.doc_id, r.source_updated_at ?? ""]),
      );

      const gone = [...indexedAt.keys()].filter((id) => !live.has(id));
      if (gone.length > 0) {
        await db
          .from("mod_chat_content_chunks")
          .delete()
          .eq("collection", source.collection)
          .in("doc_id", gone);
        report.removed += gone.length;
      }

      const stale = [...live.entries()].filter(([id, updatedAt]) => {
        if (full) return true;
        const at = indexedAt.get(id);
        return at === undefined || new Date(at) < new Date(updatedAt);
      });

      for (const [id] of stale) {
        if (budget <= 0) {
          report.pending++;
          continue;
        }
        budget--;
        try {
          await indexDocument({
            payload,
            db,
            settings,
            collection,
            source,
            id,
          });
          report.indexed++;
        } catch (e) {
          report.errors.push(
            `${source.collection}/${id}: ${e instanceof Error ? e.message : String(e)}`,
          );
        }
      }
    } catch (e) {
      report.errors.push(
        `${source.collection}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  return report;
}

async function indexDocument(opts: {
  payload: BasePayload;
  db: Db;
  settings: ResolvedChatSettings;
  collection: CollectionLike;
  source: ResolvedChatSettings["knowledgeSources"][number];
  id: string;
}): Promise<void> {
  const { payload, db, settings, collection, source, id } = opts;
  // A collection chosen at runtime, so Payload's generated types can't help.
  const findByID = payload.findByID.bind(payload) as (args: {
    collection: string;
    id: string;
    depth: number;
    overrideAccess: boolean;
  }) => Promise<Record<string, unknown> & { id: string | number }>;
  const doc = await findByID({
    collection: source.collection,
    id,
    depth: 0,
    overrideAccess: true,
  });

  const title = docTitle(doc, collection.config.admin?.useAsTitle);
  const text = extractText(doc, collection.config.flattenedFields);
  const chunks = chunkText(text);

  await db
    .from("mod_chat_content_chunks")
    .delete()
    .eq("collection", source.collection)
    .eq("doc_id", id);
  if (chunks.length === 0) return;

  const embeddings = await embedValues(
    chunks.map((c) => `${title}\n\n${c}`),
    settings,
  );
  const url = contentUrl(source.urlPattern, doc);
  const accessLevel = normalizeAccessLevel(doc.accessLevel);
  const updatedAt =
    typeof doc.updatedAt === "string"
      ? doc.updatedAt
      : new Date().toISOString();

  const { error } = await db.from("mod_chat_content_chunks").insert(
    chunks.map((content, i) => ({
      collection: source.collection,
      doc_id: id,
      chunk_index: i,
      title,
      url,
      access_level: accessLevel,
      content,
      embedding: JSON.stringify(embeddings[i]),
      source_updated_at: updatedAt,
    })),
  );
  if (error) throw new Error(error.message);
}

// --- Status (module page) ----------------------------------------------------

export interface KnowledgeStatus {
  enabled: boolean;
  available: boolean;
  passages: number;
  documents: number;
  byCollection: { collection: string; documents: number }[];
  lastIndexedAt: string | null;
}

export async function knowledgeStatus(
  db: Db,
  settings: ResolvedChatSettings,
): Promise<KnowledgeStatus> {
  const [{ count: passages }, firsts, { data: last }] = await Promise.all([
    db
      .from("mod_chat_content_chunks")
      .select("id", { count: "exact", head: true }),
    firstChunks(db),
    db
      .from("mod_chat_content_chunks")
      .select("indexed_at")
      .order("indexed_at", { ascending: false })
      .limit(1),
  ]);
  const counts = new Map<string, number>();
  for (const r of firsts) {
    counts.set(r.collection, (counts.get(r.collection) ?? 0) + 1);
  }
  return {
    enabled: settings.knowledgeEnabled,
    available: knowledgeAvailable(),
    passages: passages ?? 0,
    documents: firsts.length,
    byCollection: settings.knowledgeSources.map((s) => ({
      collection: s.label?.trim() ? s.label : s.collection,
      documents: counts.get(s.collection) ?? 0,
    })),
    lastIndexedAt: last?.[0]?.indexed_at ?? null,
  };
}

// --- Retrieval ---------------------------------------------------------------

export interface Retrieval {
  block: string;
  allowed: Passage[];
  gated: Passage[];
}

const EMPTY: Retrieval = { block: "", allowed: [], gated: [] };

/**
 * The passages that best match `query`, split by what `viewer` may read, and
 * the prompt block for them (see buildKnowledgeBlock). Never throws: a failed
 * lookup answers without site content.
 */
export async function retrieveKnowledge(opts: {
  db: Db;
  settings: ResolvedChatSettings;
  query: string;
  viewer: Viewer;
  origin?: string;
}): Promise<Retrieval> {
  const { db, settings, query, viewer, origin } = opts;
  if (!settings.knowledgeEnabled || !knowledgeAvailable() || !query.trim()) {
    return EMPTY;
  }
  try {
    const embedding = await embedQuery(query.slice(0, 4000), settings);
    const { data, error } = await db.rpc("mod_chat_match_content", {
      query_embedding: JSON.stringify(embedding),
      match_count: settings.knowledgeMaxPassages * 2,
      min_similarity: settings.knowledgeMinSimilarity,
    });
    if (error) throw new Error(error.message);
    const matches: Passage[] = data.map((m) => ({
      collection: m.collection,
      docId: m.doc_id,
      title: m.title,
      url: m.url,
      accessLevel: normalizeAccessLevel(m.access_level),
      content: m.content,
      similarity: m.similarity,
    }));
    const { allowed, gated } = splitByAccess(
      matches,
      viewer,
      settings.knowledgeMaxPassages,
    );
    const shownGated = settings.paywall.softEnabled ? gated : [];
    return {
      block: buildKnowledgeBlock({
        allowed,
        gated: shownGated,
        softPaywall: settings.paywall.softEnabled,
        gatedAnswer: settings.paywall.gatedAnswer,
        ctaUrl: settings.paywall.ctaUrl,
        origin,
      }),
      allowed,
      gated: shownGated,
    };
  } catch (e) {
    console.error("[chat] knowledge lookup failed", e);
    return EMPTY;
  }
}
