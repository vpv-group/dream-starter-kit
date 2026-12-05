import "server-only";

/**
 * Notes AI models — same Vercel AI Gateway path as the Chat module
 * (`gateway.languageModel` from the `ai` package + `@acme/config` slugs).
 */
import type { LanguageModel } from "ai";
import { gateway } from "ai";

import {
  CHAT_MODELS,
  DEFAULT_AI_MODEL,
  isAiGatewayConfigured,
  ROUTING_AI_MODEL,
} from "@acme/config";

const ALLOWED = new Set<string>(CHAT_MODELS.map((m) => m.id));

export function notesAiAvailable(): boolean {
  return isAiGatewayConfigured();
}

/**
 * Resolve a requested slug against the kit catalog; unknown → DEFAULT_AI_MODEL
 * (golden rule #5 — model ids live only in `@acme/config`).
 */
export function resolveNotesModelId(modelId?: string | null): string {
  const id = typeof modelId === "string" ? modelId.trim() : "";
  return id.length > 0 && ALLOWED.has(id) ? id : DEFAULT_AI_MODEL;
}

export function getNotesLanguageModel(modelId?: string | null): LanguageModel {
  return gateway.languageModel(resolveNotesModelId(modelId));
}

/** Cheaper model for tool-routing / classification steps. */
export function getNotesRoutingModel(): LanguageModel {
  return gateway.languageModel(ROUTING_AI_MODEL);
}
