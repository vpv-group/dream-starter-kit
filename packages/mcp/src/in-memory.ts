import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import type { McpToolContext } from "./payload-context";
import { buildMcpServer } from "./server";

/** One tool of an in-memory session, in a shape an AI SDK tool can use. */
export interface InMemoryMcpTool {
  name: string;
  title?: string;
  description?: string;
  /** The tool's JSON Schema (MCP `inputSchema`). */
  inputSchema: Record<string, unknown>;
  /** `readOnlyHint` from the tool's annotations. Everything else is a write. */
  readOnly: boolean;
}

/** What a tool call returned: its text parts joined, plus structured content. */
export interface InMemoryMcpResult {
  text: string;
  structured?: unknown;
  isError: boolean;
}

export interface InMemoryMcpSession {
  /** The server's instructions (the kit's plus any module's). */
  instructions?: string;
  tools: InMemoryMcpTool[];
  call(name: string, args: Record<string, unknown>): Promise<InMemoryMcpResult>;
  close(): Promise<void>;
}

/**
 * Connect to the kit's MCP server in the same process (no HTTP, no token):
 * the server `/mcp` serves, built for `ctx`, linked to an SDK client over an
 * in-memory transport. Every tool runs as `ctx.user`, exactly as over `/mcp`.
 * Used by the admin assistant (host service `mcp`, docs/MCP.md).
 */
export async function connectInMemory(
  ctx: McpToolContext,
): Promise<InMemoryMcpSession> {
  const server = buildMcpServer(ctx);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "kit-in-memory", version: "1.0.0" });
  await client.connect(clientTransport);

  const { tools } = await client.listTools();
  return {
    instructions: client.getInstructions(),
    tools: tools.map((t) => ({
      name: t.name,
      title: t.title ?? t.annotations?.title,
      description: t.description,
      inputSchema: t.inputSchema,
      readOnly: t.annotations?.readOnlyHint === true,
    })),
    async call(name, args) {
      const res = (await client.callTool({ name, arguments: args })) as {
        content?: { type: string; text?: string }[];
        structuredContent?: unknown;
        isError?: boolean;
      };
      const text = (res.content ?? [])
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("\n");
      return {
        text,
        structured: res.structuredContent,
        isError: res.isError === true,
      };
    },
    async close() {
      await client.close();
      await server.close();
    },
  };
}
