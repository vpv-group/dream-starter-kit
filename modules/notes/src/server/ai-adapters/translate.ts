import "server-only";

/**
 * Notes page translation via Vercel AI SDK (`generateText`) over the kit
 * AI Gateway — same model path as Chat / Docs Ask AI / Notes Ask.
 */
import { generateText } from "ai";
import { z } from "zod";

import { AI_MAX_OUTPUT_TOKENS } from "@acme/config";

import { getNotesLanguageModel, notesAiAvailable } from "./model";

const translateBodySchema = z.object({
  markdown: z.string().max(100_000),
  targetLanguage: z.string().trim().min(2).max(64),
  sourceLanguage: z.string().trim().min(2).max(64).optional(),
  noteTitle: z.string().max(300).optional(),
});

export async function notesAiTranslate(req: Request): Promise<Response> {
  if (!notesAiAvailable()) {
    return Response.json(
      { error: "AI Gateway is not configured on this server." },
      { status: 503 },
    );
  }

  const parsed = translateBodySchema.safeParse(
    await req.json().catch(() => null),
  );
  if (parsed.success === false) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const { markdown, targetLanguage, sourceLanguage, noteTitle } = parsed.data;
  const title = (noteTitle ?? "Untitled").trim() || "Untitled";
  const clipped =
    markdown.length > 40_000 ? `${markdown.slice(0, 40_000)}\n…` : markdown;
  const from =
    sourceLanguage && sourceLanguage.toLowerCase() !== "auto"
      ? sourceLanguage
      : "the detected source language";

  const { text } = await generateText({
    model: getNotesLanguageModel(),
    maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
    system:
      "You are a careful document translator. Translate the user's markdown " +
      `note from ${from} into ${targetLanguage}. ` +
      "Preserve markdown structure exactly: headings, lists, links, emphasis, " +
      "code fences, tables, and blockquotes. Keep URLs, @mentions, and emoji " +
      "unchanged. Do not add a preamble, title prefix, or commentary — return " +
      "only the translated markdown body.",
    prompt: `# ${title}\n\n${clipped || "(empty)"}`,
  });

  return Response.json({
    markdown: text.trim(),
    targetLanguage,
    sourceLanguage: sourceLanguage ?? "auto",
  });
}
