import { acceptSuggestion, rejectSuggestion } from "@platejs/suggestion";
import { SuggestionPlugin } from "@platejs/suggestion/react";

import type { ExtractedSuggestion } from "../../../suggestion-utils";
import { extractSuggestionsFromContent } from "../../../suggestion-utils";

type SuggestionEditor = {
  children: unknown;
  getApi: (plugin: typeof SuggestionPlugin) => {
    suggestion: {
      withoutSuggestions: (fn: () => void) => void;
    };
  };
  setOption: (
    plugin: typeof SuggestionPlugin,
    key: string,
    value: unknown,
  ) => void;
};

function toResolved(s: ExtractedSuggestion) {
  return {
    suggestionId: s.suggestionId,
    type: s.type === "replace" ? "replace" : s.type,
    text: s.text,
    newText: s.newText,
    createdAt: new Date(),
    userId: s.userId ?? "unknown",
  };
}

export function setNotesSuggesting(
  editor: SuggestionEditor | null | undefined,
  suggesting: boolean,
) {
  if (!editor) return;
  editor.setOption(SuggestionPlugin, "isSuggesting", suggesting);
  if (!suggesting) {
    // Ensure we leave viewing/read-only suggestion chrome behind.
    editor.setOption(SuggestionPlugin, "activeId", null);
    editor.setOption(SuggestionPlugin, "hoverId", null);
  }
}

export function acceptNotesSuggestion(
  editor: SuggestionEditor | null | undefined,
  suggestionId: string,
) {
  if (!editor) return false;
  const found = extractSuggestionsFromContent(editor.children).find(
    (s) => s.suggestionId === suggestionId,
  );
  if (!found) return false;
  const api = editor.getApi(SuggestionPlugin);
  api.suggestion.withoutSuggestions(() => {
    acceptSuggestion(editor as never, toResolved(found) as never);
  });
  return true;
}

export function rejectNotesSuggestion(
  editor: SuggestionEditor | null | undefined,
  suggestionId: string,
) {
  if (!editor) return false;
  const found = extractSuggestionsFromContent(editor.children).find(
    (s) => s.suggestionId === suggestionId,
  );
  if (!found) return false;
  const api = editor.getApi(SuggestionPlugin);
  api.suggestion.withoutSuggestions(() => {
    rejectSuggestion(editor as never, toResolved(found) as never);
  });
  return true;
}
