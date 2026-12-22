// Upstream test models (vercel/ai-chatbot lib/ai/models.mock.ts): canned
// replies used when isTestEnvironment (Playwright) — see providers.ts.
import type { LanguageModel } from "ai";

const mockResponses = {
  default: "This is a mock response for testing.",
  greeting: "Hello! How can I help you today?",
  weather: "The weather in San Francisco is sunny and 72°F.",
} as const;

const mockUsage = {
  inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 10, total: 10 },
  outputTokens: { reasoning: 0, text: 20, total: 20 },
};

/**
 * KIT ADDITION: when the system prompt carries matched site content
 * (server/knowledge), the mock lists the sources and unlock links it was
 * given, so E2E tests can see what retrieval and the soft paywall did.
 */
function knowledgeEcho(prompt: unknown): string {
  const text = (prompt as { role?: string; content?: unknown }[])
    .filter((m) => m.role === "system")
    .map((m) => (typeof m.content === "string" ? m.content : ""))
    .join("\n");
  const sources = [...text.matchAll(/^\[\d+\] (.+?) — (\S+)$/gm)].map(
    (m) => `[${m[1]}](${m[2]})`,
  );
  const unlocks = [
    ...text.matchAll(/unlock link: (\[Unlock .+?\]\(\S+?\))/g),
  ].map((m) => m[1]);
  const lines: string[] = [];
  if (sources.length) lines.push(`Sources: ${sources.join(", ")}`);
  if (unlocks.length) lines.push(`Locked: ${unlocks.join(", ")}`);
  return lines.length ? `\n\n${lines.join("\n\n")}` : "";
}

function getResponseForPrompt(prompt: unknown): string {
  return baseResponse(prompt) + knowledgeEcho(prompt);
}

function baseResponse(prompt: unknown): string {
  const promptStr = JSON.stringify(
    (prompt as { role?: string }[]).filter((m) => m.role !== "system"),
  ).toLowerCase();

  if (promptStr.includes("weather") || promptStr.includes("temperature")) {
    return mockResponses.weather;
  }
  if (
    promptStr.includes("hello") ||
    promptStr.includes("hi") ||
    promptStr.includes("hey")
  ) {
    return mockResponses.greeting;
  }

  return mockResponses.default;
}

/**
 * KIT ADDITION: a scripted admin assistant (server/assistant.ts) for E2E
 * tests. "collections" → a list_collections call; 'create a draft titled
 * "X"' → a create_content call (which waits for Confirm); after a tool
 * result it says what happened. Anything else: the default reply.
 */
type MockStep =
  | { kind: "text"; text: string }
  | { kind: "tool"; toolName: string; input: Record<string, unknown> };

function assistantStep(prompt: unknown): MockStep | null {
  const messages = prompt as { role?: string; content?: unknown }[];
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => (typeof m.content === "string" ? m.content : ""))
    .join("\n");
  if (!system.includes("You are the assistant in the admin")) return null;
  const last = messages.at(-1);
  if (last?.role === "tool") {
    const result = JSON.stringify(last.content);
    if (result.includes("execution-denied")) {
      return { kind: "text", text: "Okay, I didn't make that change." };
    }
    if (result.includes("create_content")) {
      return { kind: "text", text: "Done: the draft is saved in Posts." };
    }
    return { kind: "text", text: "Here are the collections I can use." };
  }
  const said = JSON.stringify(last?.content ?? "");
  const title = /create a draft titled \\?"([^"\\]+)\\?"/i.exec(said)?.[1];
  if (title) {
    return {
      kind: "tool",
      toolName: "create_content",
      input: { collection: "posts", data: { title } },
    };
  }
  if (/collections/i.test(said)) {
    return { kind: "tool", toolName: "list_collections", input: {} };
  }
  return null;
}

/**
 * KIT ADDITION: a scripted call of the test-only provided write tool
 * (server/test-tools.ts, offered only under Playwright) for the web chat's
 * Approve card. 'save a test note "X"' → an e2e_save_note call, which waits
 * for the person's Allow; after its result the mock repeats it, and after a
 * Deny it says nothing was saved. Only when that tool is offered.
 */
const TEST_WRITE_TOOL = "e2e_save_note";

function providedToolStep(prompt: unknown, tools: unknown): MockStep | null {
  const offered = Array.isArray(tools)
    ? (tools as { name?: string }[]).some((t) => t.name === TEST_WRITE_TOOL)
    : false;
  if (!offered) return null;
  const messages = prompt as { role?: string; content?: unknown }[];
  const last = messages.at(-1);
  if (last?.role === "tool") {
    const result = JSON.stringify(last.content);
    if (!result.includes(TEST_WRITE_TOOL)) return null;
    if (result.includes("execution-denied")) {
      return { kind: "text", text: "Okay, I didn't save the note." };
    }
    const saved = /Saved the test note: ([^"\\]*)/.exec(result)?.[1];
    return {
      kind: "text",
      text: saved ? `Done. Saved the test note: ${saved}` : "Done.",
    };
  }
  if (last?.role !== "user") return null;
  const said = JSON.stringify(last.content);
  const text = /save a test note \\?"([^"\\]+)\\?"/i.exec(said)?.[1];
  return text
    ? { kind: "tool", toolName: TEST_WRITE_TOOL, input: { text } }
    : null;
}

function streamStep(step: MockStep) {
  return {
    stream: new ReadableStream({
      start(controller) {
        if (step.kind === "tool") {
          controller.enqueue({
            type: "tool-call",
            toolCallId: `call-${Math.random().toString(36).slice(2)}`,
            toolName: step.toolName,
            input: JSON.stringify(step.input),
          });
          controller.enqueue({
            finishReason: { raw: "tool_calls", unified: "tool-calls" },
            type: "finish",
            usage: mockUsage,
          });
        } else {
          controller.enqueue({ id: "t1", type: "text-start" });
          controller.enqueue({
            delta: step.text,
            id: "t1",
            type: "text-delta",
          });
          controller.enqueue({ id: "t1", type: "text-end" });
          controller.enqueue({
            finishReason: "stop",
            type: "finish",
            usage: mockUsage,
          });
        }
        controller.close();
      },
    }),
  };
}

const createMockModel = (): LanguageModel =>
  ({
    defaultObjectGenerationMode: "tool",
    doGenerate: async ({ prompt }: { prompt: unknown }) => ({
      content: [{ text: getResponseForPrompt(prompt), type: "text" }],
      finishReason: "stop",
      usage: mockUsage,
      warnings: [],
    }),
    doStream: ({ prompt, tools }: { prompt: unknown; tools?: unknown }) => {
      const step = assistantStep(prompt) ?? providedToolStep(prompt, tools);
      if (step) return streamStep(step);
      const response = getResponseForPrompt(prompt);
      const words = response.split(" ");

      return {
        stream: new ReadableStream({
          async start(controller) {
            controller.enqueue({ id: "t1", type: "text-start" });
            await words.reduce<Promise<void>>(async (previous, word) => {
              await previous;
              controller.enqueue({
                delta: `${word} `,
                id: "t1",
                type: "text-delta",
              });
              await new Promise((resolve) => {
                setTimeout(resolve, 10);
              });
            }, Promise.resolve());
            controller.enqueue({ id: "t1", type: "text-end" });
            controller.enqueue({
              finishReason: "stop",
              type: "finish",
              usage: mockUsage,
            });
            controller.close();
          },
        }),
      };
    },
    modelId: "mock-model",
    provider: "mock",
    specificationVersion: "v3",
    supportedUrls: {},
  }) as unknown as LanguageModel;

const createMockTitleModel = (): LanguageModel =>
  ({
    defaultObjectGenerationMode: "tool",
    doGenerate: async () => ({
      content: [{ text: "Test Conversation", type: "text" }],
      finishReason: "stop",
      usage: {
        inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 5, total: 5 },
        outputTokens: { reasoning: 0, text: 5, total: 5 },
      },
      warnings: [],
    }),
    doStream: () => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ id: "t1", type: "text-start" });
          controller.enqueue({
            delta: "Test Conversation",
            id: "t1",
            type: "text-delta",
          });
          controller.enqueue({ id: "t1", type: "text-end" });
          controller.enqueue({
            finishReason: "stop",
            type: "finish",
            usage: {
              inputTokens: {
                cacheRead: 0,
                cacheWrite: 0,
                noCache: 5,
                total: 5,
              },
              outputTokens: { reasoning: 0, text: 5, total: 5 },
            },
          });
          controller.close();
        },
      }),
    }),
    modelId: "mock-title-model",
    provider: "mock",
    specificationVersion: "v3",
    supportedUrls: {},
  }) as unknown as LanguageModel;

export const chatModel = createMockModel();
export const titleModel = createMockTitleModel();
