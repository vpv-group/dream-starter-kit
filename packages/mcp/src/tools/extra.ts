import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { McpToolContext } from "../payload-context";
import { jsonResult, runTool } from "./shared";

/**
 * Host-supplied tools (installed modules). Results are plain JSON, errors
 * become `isError` results, exactly like the built-in tools. A name that
 * collides with an already-registered tool is skipped rather than throwing,
 * so one misbehaving module can't take the whole server down.
 */
export function registerExtraTools(
  server: McpServer,
  ctx: McpToolContext,
): void {
  const seen = new Set<string>();
  for (const tool of ctx.extraTools ?? []) {
    if (seen.has(tool.name)) continue;
    seen.add(tool.name);
    try {
      server.registerTool(
        tool.name,
        {
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: toolAnnotations(tool),
        },
        (args: Record<string, unknown>) =>
          runTool(async () => {
            const result = await tool.run(args);
            return jsonResult(
              result ?? { ok: true },
              result && typeof result === "object" && !Array.isArray(result)
                ? (result as Record<string, unknown>)
                : undefined,
            );
          }),
      );
    } catch (err) {
      console.error(`[mcp] skipped tool ${tool.name}`, err);
    }
  }
}

/**
 * MCP annotations from a tool's flags. Write tools say whether they're
 * destructive (clients warn harder) and idempotent; read-only tools only say
 * that, since the other hints are meaningless for them. A tool that declares
 * nothing is a write that may be destructive (the MCP defaults), and a
 * read-only token can't call it.
 */
export function toolAnnotations(tool: {
  readOnly?: boolean;
  destructive?: boolean;
  idempotent?: boolean;
}): {
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
} {
  if (tool.readOnly) return { readOnlyHint: true };
  return {
    readOnlyHint: false,
    destructiveHint: tool.destructive ?? tool.readOnly === undefined,
    idempotentHint: tool.idempotent ?? false,
  };
}
