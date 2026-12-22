import { describe, expect, it } from "vitest";

import type { ChatToolProvider } from "../src/server/provided-tools";
import { providedTools } from "../src/server/provided-tools";
import {
  chatToolProviders,
  TEST_TOOL_PROVIDER_SLUG,
  TEST_WRITE_TOOL,
  testToolProvider,
} from "../src/server/test-tools";
import { chatModel } from "../src/vendor/lib/ai/models.mock";

/* The test-only write tool behind the web chat's Approve card E2E. */

const installed = (): [string, ChatToolProvider][] => [
  ["sites", { chatTools: () => Promise.resolve({ tools: [] }) }],
];

describe("chatToolProviders", () => {
  it("is only the installed providers when the E2E switch is off", () => {
    expect(chatToolProviders(false, installed).map(([s]) => s)).toEqual([
      "sites",
    ]);
  });

  it("adds the test provider last under the E2E switch", () => {
    const list = chatToolProviders(true, installed);
    expect(list.map(([s]) => s)).toEqual(["sites", TEST_TOOL_PROVIDER_SLUG]);
    expect(list.at(-1)?.[1]).toBe(testToolProvider);
  });
});

describe("the test write tool", () => {
  const input = {
    userId: "00000000-0000-4000-8000-00000000000a",
    isAnonymous: false,
    channel: "web" as const,
    getPayload: () => Promise.reject(new Error("not needed")),
  };

  it("waits for Approve in the web chat and says what it saved", async () => {
    const provided = await providedTools(
      input,
      [],
      () => chatToolProviders(true, () => []),
      { isEnabled: () => Promise.resolve(true) },
    );
    const t = provided.tools[TEST_WRITE_TOOL] as unknown as {
      needsApproval?: boolean;
      execute: (a: unknown, o: unknown) => Promise<unknown>;
    };
    expect(t.needsApproval).toBe(true);
    expect(
      await t.execute({ text: "Buy milk" }, { toolCallId: "1", messages: [] }),
    ).toEqual({ result: "Saved the test note: Buy milk" });
  });

  it("is left out of the app chat, which has no Approve step", async () => {
    const provided = await providedTools(
      { ...input, channel: "native" },
      [],
      () => chatToolProviders(true, () => []),
      { isEnabled: () => Promise.resolve(true) },
    );
    expect(provided.tools).toEqual({});
  });
});

describe("the mock model's test note script", () => {
  type Part = Record<string, unknown>;
  const model = chatModel as unknown as {
    doStream: (o: { prompt: unknown; tools?: unknown }) => {
      stream: ReadableStream<Part>;
    };
  };
  async function parts(prompt: unknown, tools?: unknown): Promise<Part[]> {
    const out: Part[] = [];
    const reader = model.doStream({ prompt, tools }).stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return out;
      out.push(value);
    }
  }
  const tools = [{ type: "function", name: TEST_WRITE_TOOL }];
  const ask = [
    {
      role: "user",
      content: [{ type: "text", text: 'Please save a test note "Buy milk"' }],
    },
  ];

  it("calls the tool when it is offered", async () => {
    const out = await parts(ask, tools);
    const call = out.find((p) => p.type === "tool-call");
    expect(call).toMatchObject({ toolName: TEST_WRITE_TOOL });
    expect(JSON.parse(String(call?.input))).toEqual({ text: "Buy milk" });
  });

  it("only answers in text when the tool isn't offered", async () => {
    const out = await parts(ask);
    expect(out.some((p) => p.type === "tool-call")).toBe(false);
  });

  it("repeats the tool's result, or says nothing was saved after a Deny", async () => {
    const result = (output: unknown) => [
      ...ask,
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: "c1",
            toolName: TEST_WRITE_TOOL,
            output,
          },
        ],
      },
    ];
    const text = (out: Part[]) =>
      out
        .filter((p) => p.type === "text-delta")
        .map((p) => String(p.delta))
        .join("");
    expect(
      text(
        await parts(
          result({
            type: "json",
            value: { result: "Saved the test note: Buy milk" },
          }),
          tools,
        ),
      ),
    ).toBe("Done. Saved the test note: Buy milk");
    expect(text(await parts(result({ type: "execution-denied" }), tools))).toBe(
      "Okay, I didn't save the note.",
    );
  });
});
