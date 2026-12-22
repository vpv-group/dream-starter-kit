import "server-only";

import type {
  ModuleConnectionChecks,
  ModuleConnectionStatus,
} from "@acme/mod-kit/admin";

import { loadChatSettings } from "../server/settings";

/**
 * AI Chat's connections on /admin/connections (manifest
 * `admin.connections`, docs/CONNECTIONS.md → Module connections).
 *
 * Voice input sends audio to OpenAI directly with OPENAI_API_KEY (the AI
 * Gateway doesn't proxy transcription, src/server/transcribe.ts). The check
 * asks OpenAI to list its models with the key: free, and it reads nothing of
 * the account. It never transcribes anything.
 */
const OPENAI_MODELS_URL = "https://api.openai.com/v1/models";

/** Under the page's 3 seconds a check. */
const TIMEOUT_MS = 2_500;

/** What OpenAI says about a key (`fetchImpl` is for tests). */
export async function checkOpenAiKey(
  key: string,
  fetchImpl: typeof fetch = fetch,
): Promise<"accepted" | "rejected" | "limited"> {
  const res = await fetchImpl(OPENAI_MODELS_URL, {
    headers: { authorization: `Bearer ${key}` },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.ok) return "accepted";
  if (res.status === 401 || res.status === 403) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: unknown };
    } | null;
    // A restricted key may not list models; OpenAI still knows it.
    return body?.error?.code === "invalid_api_key" ? "rejected" : "limited";
  }
  // Anything else (rate limit, outage) isn't an answer about the key.
  throw new Error(`OpenAI answered HTTP ${res.status}`);
}

/** The voice input card's status, from the key and the Transcription tab. */
export async function transcriptionStatus(input: {
  key: string | undefined;
  voiceInputOn: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ModuleConnectionStatus> {
  const off = input.voiceInputOn ? "" : " Voice input is off in AI Chat.";
  if (!input.key) {
    return {
      status: "not-connected",
      detail: input.voiceInputOn
        ? "Voice input is on, but OPENAI_API_KEY isn't set."
        : "OPENAI_API_KEY isn't set. Voice input is off.",
    };
  }
  const answer = await checkOpenAiKey(input.key, input.fetchImpl);
  if (answer === "rejected") {
    return { status: "error", detail: "OpenAI rejected OPENAI_API_KEY." };
  }
  return {
    status: "connected",
    detail: `OpenAI accepted the key.${off}`,
  };
}

export const connections: ModuleConnectionChecks = {
  transcription: async ({ req }) => {
    const settings = await loadChatSettings(req.payload, { req });
    return transcriptionStatus({
      key: process.env.OPENAI_API_KEY?.trim(),
      voiceInputOn: settings.transcriptionEnabled === true,
    });
  },
};
