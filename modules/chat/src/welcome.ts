/**
 * The empty chat's welcome (Modules → AI Chat → Settings → Welcome): a
 * title, a line of text and up to four suggested questions. Client-safe
 * and pure: the settings screen's defaults, the server's `GET /config` and
 * the chat UI share it.
 */
export interface ChatWelcome {
  title: string;
  text: string;
  suggestions: string[];
}

export const DEFAULT_WELCOME: ChatWelcome = {
  title: "What can I help with?",
  text: "Ask a question to get started.",
  suggestions: [],
};

export const MAX_WELCOME_SUGGESTIONS = 4;
const MAX_SUGGESTION_LENGTH = 120;

/** Staff's saved values → what the chat shows (blank falls back). */
export function resolveWelcome(saved: {
  welcomeTitle?: string | null;
  welcomeText?: string | null;
  welcomeSuggestions?: string | null;
}): ChatWelcome {
  const seen = new Set<string>();
  const suggestions: string[] = [];
  for (const line of (saved.welcomeSuggestions ?? "").split(/\r?\n/)) {
    const text = line.trim().slice(0, MAX_SUGGESTION_LENGTH);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    suggestions.push(text);
    if (suggestions.length === MAX_WELCOME_SUGGESTIONS) break;
  }
  const title = saved.welcomeTitle?.trim() ?? "";
  return {
    title: title === "" ? DEFAULT_WELCOME.title : title,
    // An empty text is a choice (title only); only "never saved" falls back.
    text:
      saved.welcomeText === null || saved.welcomeText === undefined
        ? DEFAULT_WELCOME.text
        : saved.welcomeText.trim(),
    suggestions,
  };
}
