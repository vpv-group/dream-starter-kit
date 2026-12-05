import "server-only";

/**
 * Notes Copilot — ghost-text completion via the kit Vercel AI Gateway.
 * Replaces Plate's demo route that required a browser-supplied API key.
 */
import { generateText } from "ai";

import { AI_MAX_OUTPUT_TOKENS } from "@acme/config";

import {
  getNotesLanguageModel,
  notesAiAvailable,
  resolveNotesModelId,
} from "./model";

export async function notesAiCopilot(req: Request): Promise<Response> {
  if (!notesAiAvailable()) {
    return Response.json(
      { error: "AI Gateway is not configured on this server." },
      { status: 503 },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    instructions?: string;
    model?: string;
    prompt?: string;
    system?: string;
  } | null;

  if (!body?.prompt || typeof body.prompt !== "string") {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const modelId = resolveNotesModelId(body.model);

  try {
    const result = await generateText({
      abortSignal: req.signal,
      instructions: body.instructions ?? body.system,
      maxOutputTokens: Math.min(50, AI_MAX_OUTPUT_TOKENS),
      model: getNotesLanguageModel(modelId),
      prompt: body.prompt,
      temperature: 0.7,
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return Response.json(null, { status: 408 });
    }
    console.error("[notes ai/copilot]", error);
    return Response.json(
      { error: "Failed to process AI request" },
      { status: 500 },
    );
  }
}
