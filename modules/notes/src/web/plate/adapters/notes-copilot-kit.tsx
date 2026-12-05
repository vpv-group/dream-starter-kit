"use client";

/**
 * Adapter over upstream CopilotKit — routes completion to
 * `/api/mod/notes/ai/copilot` and drops the faker mock. Leave upstream
 * `copilot-kit.tsx` untouched for shadcn overwrite.
 * Uses kit `DEFAULT_AI_MODEL`; gateway auth stays server-side.
 */
import type { TElement } from "platejs";

import { CopilotPlugin } from "@platejs/ai/react";
import { serializeMd, stripMarkdown } from "@platejs/markdown";

import { DEFAULT_AI_MODEL } from "@acme/config";

import { MarkdownKit } from "../components/editor/plugins/markdown-kit";
import { GhostText } from "../components/ui/ghost-text";

export const NotesCopilotKit = [
  ...MarkdownKit,
  CopilotPlugin.configure(({ api }) => ({
    options: {
      completeOptions: {
        api: "/api/mod/notes/ai/copilot",
        body: {
          model: DEFAULT_AI_MODEL,
          instructions: `You are an advanced AI writing assistant, similar to VSCode Copilot but for general text. Your task is to predict and generate the next part of the text based on the given context.

Rules:
- Continue the text naturally up to the next punctuation mark (., ,, ;, :, ?, or !).
- Maintain style and tone. Don't repeat given text.
- For unclear context, provide the most likely continuation.
- Handle code snippets, lists, or structured text if needed.
- Don't include """ in your response.
- CRITICAL: Always end with a punctuation mark.
- CRITICAL: Avoid starting a new block. Do not use block formatting like >, #, 1., 2., -, etc. The suggestion should continue in the same block as the context.
- If no context is provided or you can't generate a continuation, return "0" without explanation.`,
        },
        onFinish: (_, completion) => {
          if (completion === "0") return;
          api.copilot.setBlockSuggestion({
            text: stripMarkdown(completion),
          });
        },
      },
      debounceDelay: 500,
      renderGhostText: GhostText,
      getPrompt: ({ editor }) => {
        const contextEntry = editor.api.block({ highest: true });
        if (!contextEntry) return "";
        const prompt = serializeMd(editor, {
          value: [contextEntry[0] as TElement],
        });
        return `Continue the text up to the next punctuation mark:
"""
${prompt}
"""`;
      },
    },
    shortcuts: {
      accept: { keys: "tab" },
      acceptNextWord: { keys: "mod+right" },
      reject: { keys: "escape" },
      triggerSuggestion: { keys: "ctrl+space" },
    },
  })),
];
