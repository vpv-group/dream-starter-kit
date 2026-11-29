import type { JSONSchema7, ToolSet } from "ai";
import { jsonSchema, tool } from "ai";

import type { ModHostMcpSession } from "@acme/mod-kit/server";

/** Longest tool output the model gets back (characters). */
export const TOOL_OUTPUT_LIMIT = 8000;

export function clip(text: string, limit = TOOL_OUTPUT_LIMIT): string {
  return text.length > limit
    ? `${text.slice(0, limit)}\n… (cut: ${text.length - limit} more characters)`
    : text;
}

/** What a tool call returns to the model and the panel. */
export type AssistantToolOutput = { result: string } | { error: string };

/**
 * The kit's MCP tools as AI SDK tools for the admin assistant. Read-only
 * tools run straight away; every other tool waits for the person's Confirm
 * (AI SDK tool approval; PLAN §18.4, decision Q17). The call itself runs in
 * the host's MCP session, as the signed-in staff member.
 */
export function assistantTools(session: ModHostMcpSession): ToolSet {
  return Object.fromEntries(
    session.tools.map((t) => [
      t.name,
      tool({
        description: t.description ?? t.title ?? t.name,
        inputSchema: jsonSchema<Record<string, unknown>>(
          t.inputSchema as JSONSchema7,
        ),
        needsApproval: !t.readOnly,
        execute: async (args): Promise<AssistantToolOutput> => {
          const res = await session.call(t.name, args);
          return res.isError
            ? { error: clip(res.text || "The tool failed.") }
            : { result: clip(res.text) };
        },
      }),
    ]),
  );
}
