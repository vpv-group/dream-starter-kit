import { listModServices } from "@acme/mod-kit/server";

import type { ChatToolProvider } from "./provided-tools";
import { isTestEnvironment } from "../vendor/lib/constants";

/**
 * A provided tool that exists only for the end-to-end tests: the web chat's
 * Approve card for a `write` tool can't be reached without one, and no
 * preinstalled module gives chat tools. It is added only under the same
 * switch that swaps the chat models for the scripted mock models
 * (`isTestEnvironment`, set by the Playwright web server), never on a real
 * site. It changes nothing: it only says what it would have saved.
 *
 * The mock model calls it when a message asks to 'save a test note "…"'
 * (`models.mock.ts`); `tooling/web-e2e/src/chat-tool-approval.spec.ts`
 * drives it.
 */

/** Listed as chat's own, so a switched-on chat module is the switch. */
export const TEST_TOOL_PROVIDER_SLUG = "chat";

export const TEST_WRITE_TOOL = "e2e_save_note";

export const testToolProvider: ChatToolProvider = {
  chatTools: () =>
    Promise.resolve({
      tools: [
        {
          name: TEST_WRITE_TOOL,
          kind: "write",
          description:
            "Test only: save a short note. It asks for the person's Approve first.",
          inputSchema: {
            type: "object",
            properties: { text: { type: "string" } },
            required: ["text"],
          },
          execute: (input) => {
            const text =
              typeof input.text === "string" ? input.text.slice(0, 80) : "";
            return Promise.resolve({ result: `Saved the test note: ${text}` });
          },
        },
      ],
    }),
};

/**
 * The installed providers, plus the test provider when the end-to-end
 * switch is on (last, so it never takes a real provider's tool name).
 */
export function chatToolProviders(
  test: boolean = isTestEnvironment,
  installed: () => [string, ChatToolProvider][] = () =>
    listModServices<ChatToolProvider>(),
): [string, ChatToolProvider][] {
  const list = installed();
  return test ? [...list, [TEST_TOOL_PROVIDER_SLUG, testToolProvider]] : list;
}
