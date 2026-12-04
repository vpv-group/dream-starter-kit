import "server-only";

import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from "ai";
import { z } from "zod/v4";

import type { ModPublicRouteTable, ModRouteTable } from "@acme/mod-kit/server";
import {
  AI_MAX_OUTPUT_TOKENS,
  DEFAULT_AI_MODEL,
  isAiGatewayConfigured,
} from "@acme/config";

import type { DocsSettings } from "../payload/settings";
import { loadDocsIndex, scoreDocs } from "./search";

const json = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status });

/** Public: full-text-ish search for the ⌘K palette (no AI, no auth). */
export const publicRoutes: ModPublicRouteTable = {
  "GET /search": async (req, ctx) => {
    const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
    if (!q) return Response.json({ results: [] });
    const docs = await loadDocsIndex(await ctx.getPayload());
    const results = scoreDocs(q, docs, 8).map((d) => ({
      title: d.title,
      slug: d.slug,
      excerpt: d.excerpt,
      category: d.category,
    }));
    return Response.json({ results });
  },
};

const uiMessageSchema = z.looseObject({
  id: z.string().optional(),
  role: z.string(),
  parts: z
    .array(z.looseObject({ type: z.string(), text: z.string().optional() }))
    .optional(),
});
const askBodySchema = z.object({
  messages: z.array(uiMessageSchema),
  currentSlug: z.string().optional(),
});

/** Authed (golden rule #6): grounded Q&A over the docs. Retrieves top docs by
 * keyword (+ the page in view) and streams a cited answer. */
export const routes: ModRouteTable = {
  "POST /ask": async (req, ctx) => {
    if (!isAiGatewayConfigured()) {
      return json(503, { error: "AI is not configured" });
    }
    const parsed = askBodySchema.safeParse(await req.json().catch(() => null));
    if (parsed.success === false) {
      return json(400, { error: "Invalid request" });
    }
    const { messages, currentSlug } = parsed.data;

    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const query = (lastUser?.parts ?? [])
      .filter((p) => p.type === "text")
      .map((p) => p.text ?? "")
      .join(" ");

    const docs = await loadDocsIndex(await ctx.getPayload());
    const top = scoreDocs(query, docs, 4);
    if (currentSlug) {
      const cur = docs.find((d) => d.slug === currentSlug);
      if (cur && !top.some((d) => d.slug === currentSlug)) top.unshift(cur);
    }

    const context = top
      .map(
        (d) =>
          `<doc slug="${d.slug}" title="${d.title}">\n${d.text.slice(0, 4000)}\n</doc>`,
      )
      .join("\n\n");

    const instructions = `You answer questions about this product using ONLY the documentation excerpts below. If the answer isn't in them, say so and suggest where to look. Be concise. Cite the doc slugs you used at the end as "Sources: <slug>, <slug>".

${context || "(no matching docs found)"}`;

    const result = streamText({
      model: DEFAULT_AI_MODEL,
      instructions,
      messages: await convertToModelMessages(
        messages as Parameters<typeof convertToModelMessages>[0],
      ),
      maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
    });
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({ stream: result.stream }),
    });
  },

  // Staff-only manual trigger (CI / webhook) for the GitHub sync.
  "POST /sync": async (_req, ctx) => {
    const { data: profile } = await ctx.supabase
      .from("profiles")
      .select("is_staff")
      .eq("id", ctx.user.id)
      .single();
    if (!profile?.is_staff) return json(403, { error: "Staff only" });

    const payload = await ctx.getPayload();
    const { getModuleSettings } = await import("@acme/mod-kit/payload");
    const { settings } = await import("../payload/settings");
    const { syncDocsFromGitHub } = await import("./sync");
    const docsSettings = await getModuleSettings<DocsSettings>(
      payload,
      settings,
    );
    try {
      const r = await syncDocsFromGitHub(payload, docsSettings);
      return Response.json({ ok: true, ...r });
    } catch (e) {
      return json(500, {
        error: e instanceof Error ? e.message : "Sync failed",
      });
    }
  },
};
