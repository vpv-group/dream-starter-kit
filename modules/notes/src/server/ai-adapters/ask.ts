import "server-only";

/**
 * Notes page Ask AI — same kit Gateway + streaming stack as Docs Ask AI /
 * Chat admin assistant, grounded on the current note's markdown.
 */
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from "ai";
import { z } from "zod";

import { AI_MAX_OUTPUT_TOKENS } from "@acme/config";

import { getNotesLanguageModel, notesAiAvailable } from "./model";

const uiMessageSchema = z.looseObject({
  id: z.string().optional(),
  role: z.string(),
  parts: z
    .array(z.looseObject({ type: z.string(), text: z.string().optional() }))
    .optional(),
});

const askBodySchema = z.object({
  messages: z.array(uiMessageSchema),
  noteId: z.string().uuid().optional(),
  noteTitle: z.string().max(300).optional(),
  /** Current page markdown used as chat context. */
  pageMarkdown: z.string().max(100_000).optional(),
});

export async function notesAiAsk(req: Request): Promise<Response> {
  if (!notesAiAvailable()) {
    return Response.json(
      { error: "AI Gateway is not configured on this server." },
      { status: 503 },
    );
  }

  const parsed = askBodySchema.safeParse(await req.json().catch(() => null));
  if (parsed.success === false) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const { messages, noteTitle, pageMarkdown } = parsed.data;
  const title = (noteTitle ?? "Untitled").trim() || "Untitled";
  const markdown = (pageMarkdown ?? "").trim();
  const clipped =
    markdown.length > 24_000 ? `${markdown.slice(0, 24_000)}\n…` : markdown;

  const instructions = `You are the Notes AI assistant in Dream. Answer questions about the current note page using ONLY the markdown context below. Be concise and practical. If the answer isn't in the page, say so.

<note title="${title.replace(/"/g, "'")}">
${clipped || "(empty note)"}
</note>`;

  const result = streamText({
    model: getNotesLanguageModel(),
    instructions,
    messages: await convertToModelMessages(
      messages as Parameters<typeof convertToModelMessages>[0],
    ),
    maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
