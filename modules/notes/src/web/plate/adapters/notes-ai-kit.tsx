"use client";

/**
 * Adapter over upstream `plugins/ai-kit` — points AI chat at the Notes module
 * route (`/api/mod/notes/ai/command`) instead of Plate's `/api/ai/command`.
 * Model slug defaults to `DEFAULT_AI_MODEL` (golden rule #5); no client API key.
 * Do not edit upstream ai-kit; change this file when the kit path changes.
 */
import { DEFAULT_AI_MODEL } from "@acme/config";

import {
  AIKit as UpstreamAIKit,
  aiChatPlugin,
} from "../components/editor/plugins/ai-kit";

export { aiChatPlugin };

const notesAiChat = aiChatPlugin.extend({
  options: {
    chatOptions: {
      api: "/api/mod/notes/ai/command",
      body: {
        model: DEFAULT_AI_MODEL,
      },
    },
  },
});

/** Drop upstream AIChatPlugin, keep the rest of AIKit, inject Notes API. */
export const NotesAIKit = [
  ...UpstreamAIKit.filter((p) => p.key !== aiChatPlugin.key),
  notesAiChat,
];
