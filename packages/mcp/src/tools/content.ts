import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Where } from "payload";
import { z } from "zod";

import type { McpToolContext } from "../payload-context";
import type { ToolResult } from "./shared";
import type { DroppedField } from "./verify";
import {
  createDoc,
  deleteDoc,
  findDoc,
  findDocs,
  getCollectionFields,
  updateDoc,
} from "../payload-context";
import { collectionInfoFor, collectionsFor, docTitle } from "./registry";
import { errorResult, jsonResult, runTool } from "./shared";
import { collectFieldMeta, detectDroppedFields } from "./verify";

/**
 * Re-read a just-written document and confirm every field the caller supplied
 * actually persisted. Returns null when the write fully landed; otherwise an
 * `isError` result naming the dropped fields — so a partial write is never
 * reported as a success (the Payload write echo is never trusted as proof; see
 * verify.ts). `requested` is the caller's `data`; `id` is the document id.
 */
async function verifyWrite(
  ctx: McpToolContext,
  slug: string,
  id: string | number,
  requested: Record<string, unknown>,
  op: "create" | "update",
): Promise<{ doc: Record<string, unknown> | null; error: ToolResult | null }> {
  const fresh = await findDoc(ctx, slug, String(id), 0);
  if (!fresh) return { doc: null, error: null };

  const dropped = detectDroppedFields({
    requested,
    persisted: fresh,
    fields: collectFieldMeta(getCollectionFields(ctx, slug)),
  });
  if (dropped.length === 0) return { doc: fresh, error: null };

  return { doc: fresh, error: droppedResult(op, slug, id, dropped, fresh) };
}

function droppedResult(
  op: "create" | "update",
  slug: string,
  id: string | number,
  dropped: DroppedField[],
  doc: Record<string, unknown>,
): ToolResult {
  const verb = op === "create" ? "Created" : "Updated";
  const lines = dropped.map((d) => `  - ${d.field}: ${d.reason}`).join("\n");
  const message =
    `${verb} ${slug}/${id}, but ${dropped.length} supplied field(s) were NOT ` +
    `persisted:\n${lines}\n\nReported as an error so this is not mistaken for ` +
    `a success. The document was saved with the fields above ignored — fix ` +
    `them and retry. Verify with read_content (never the write echo).`;
  return {
    content: [
      {
        type: "text",
        text: `${message}\n\n${JSON.stringify({ dropped, doc }, null, 2)}`,
      },
    ],
    isError: true,
  };
}

/**
 * The generic CMS content tools: search / read / create / update / delete
 * across the allowlisted collections. Every call runs through the Payload Local
 * API as the staff user (access enforced), so e.g. an author who lacks create
 * access on a collection simply gets a permission error back.
 */
export function registerContentTools(
  server: McpServer,
  ctx: McpToolContext,
): void {
  const collection = z
    .enum(collectionsFor(ctx).map((c) => c.slug) as [string, ...string[]])
    .describe("The CMS collection slug (see list_collections).");

  server.registerTool(
    "search_content",
    {
      title: "Search content",
      annotations: { readOnlyHint: true },
      description:
        "Search a CMS collection. Optional free-text `query` matches the " +
        "collection's title/text fields; results are paginated. Use " +
        "list_collections to see available collections.",
      inputSchema: {
        collection,
        query: z.string().optional().describe("Free-text search (optional)."),
        limit: z.number().int().min(1).max(100).optional(),
        page: z.number().int().min(1).optional(),
      },
    },
    ({ collection: slug, query, limit, page }) =>
      runTool(async () => {
        const info = collectionInfoFor(ctx, slug);
        if (!info) return errorResult(`Unknown collection: ${slug}`);

        let where: Where | undefined;
        if (query?.trim()) {
          where = {
            or: info.searchFields.map((field) => ({
              [field]: { like: query },
            })),
          };
        }

        const res = await findDocs(ctx, slug, { where, limit, page });
        return jsonResult({
          collection: slug,
          total: res.totalDocs,
          page: res.page,
          totalPages: res.totalPages,
          results: res.docs.map((doc) => ({
            id: doc.id,
            title: docTitle(info, doc),
            status: doc._status ?? doc.status ?? null,
            updatedAt: doc.updatedAt ?? null,
          })),
        });
      }),
  );

  server.registerTool(
    "read_content",
    {
      title: "Read content",
      annotations: { readOnlyHint: true },
      description:
        "Fetch a single document by collection + id, with relationships " +
        "populated one level deep.",
      inputSchema: { collection, id: z.string() },
    },
    ({ collection: slug, id }) =>
      runTool(async () => {
        const doc = await findDoc(ctx, slug, id);
        if (!doc) return errorResult(`Not found: ${slug}/${id}`);
        return jsonResult(doc);
      }),
  );

  server.registerTool(
    "create_content",
    {
      title: "Create content",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      description:
        "Create a document in a collection. `data` is the collection's fields " +
        "as JSON. For image-enabled collections (posts, pages, videos, audio, " +
        "events, series, locations) set `imagePrompt` (+ optional `imageAlt`) " +
        "and the doc's hero/OG images are generated and attached automatically " +
        "on save — no need to call generate_media or upload anything. The write " +
        "is re-read and verified: if any field you supplied was not stored " +
        "(access-restricted, read-only/derived, or invalid — e.g. a `blocks` " +
        "entry missing its `blockType`), the call returns an error naming those " +
        "fields rather than a false success.",
      inputSchema: {
        collection,
        data: z.record(z.string(), z.unknown()).describe("Field values."),
      },
    },
    ({ collection: slug, data }) =>
      runTool(async () => {
        const doc = await createDoc(ctx, slug, data);
        const { doc: fresh, error } = await verifyWrite(
          ctx,
          slug,
          doc.id as string | number,
          data,
          "create",
        );
        if (error) return error;
        return jsonResult({ created: true, id: doc.id, doc: fresh ?? doc });
      }),
  );

  server.registerTool(
    "update_content",
    {
      title: "Update content",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
      },
      description:
        "Update a document by id. `data` contains only the fields to change. " +
        "Setting `imagePrompt` on an image-enabled collection regenerates any " +
        "empty image slots on save (clear a slot to regenerate just that one). " +
        "The write is re-read and verified: if any field you supplied was not " +
        "stored (access-restricted, read-only/derived, or invalid — e.g. a " +
        "`blocks` entry missing its `blockType`), the call returns an error " +
        "naming those fields rather than a false success.",
      inputSchema: {
        collection,
        id: z.string(),
        data: z.record(z.string(), z.unknown()).describe("Fields to change."),
      },
    },
    ({ collection: slug, id, data }) =>
      runTool(async () => {
        const doc = await updateDoc(ctx, slug, id, data);
        const { doc: fresh, error } = await verifyWrite(
          ctx,
          slug,
          doc.id as string | number,
          data,
          "update",
        );
        if (error) return error;
        return jsonResult({ updated: true, id: doc.id, doc: fresh ?? doc });
      }),
  );

  server.registerTool(
    "delete_content",
    {
      title: "Delete content",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
      },
      description:
        "Delete a document by id. Soft-deletes (moves to Trash) for collections " +
        "with trash enabled; hard-deletes otherwise.",
      inputSchema: { collection, id: z.string() },
    },
    ({ collection: slug, id }) =>
      runTool(async () => {
        const doc = await deleteDoc(ctx, slug, id);
        return jsonResult({ deleted: true, id: doc.id });
      }),
  );
}
