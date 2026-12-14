import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import type { McpToolContext } from "./payload-context";
import { MCP_WRITE_SCOPE } from "./auth/scopes";
import { registerChatGptTools } from "./tools/chatgpt";
import { registerCollectionTools } from "./tools/collections";
import { registerContentTools } from "./tools/content";
import { registerExtraTools } from "./tools/extra";
import { registerMediaTools } from "./tools/media";
import { registerNotificationTools } from "./tools/notifications";
import { errorResult } from "./tools/shared";
import { registerUpdateTools } from "./tools/updates";

const SERVER_INFO = { name: "dream-starter-kit", version: "1.0.0" };

const INSTRUCTIONS =
  "Manage this workspace's Payload CMS content and push notifications. " +
  "Call list_collections to discover collections, then search_content / " +
  "read_content / create_content / update_content / delete_content. Use " +
  "notify_schedule to schedule a push notification. `search` and `fetch` are " +
  "provided for ChatGPT-style retrieval. All actions run with your CMS " +
  "permissions.";

/** Added when the host offers `kit_updates` (release notes aren't in the CMS). */
const UPDATES_INSTRUCTIONS =
  "For questions about Dream, kit or module updates, releases, versions or " +
  "what's new, call kit_updates (Dream's changelog and this site's " +
  "installed versions) instead of searching the CMS.";

/** Added when the caller's token is read only (`mcp:read`). */
const READ_ONLY_INSTRUCTIONS =
  "This connection is read only: tools that change data will refuse. To " +
  "make changes, reconnect and allow read and change access.";

/** What a write tool answers on a read-only token. */
export const READ_ONLY_REFUSAL =
  `This connection is read only (${MCP_WRITE_SCOPE} was not granted), so ` +
  "this tool can't run. Reconnect the AI assistant and allow read and " +
  "change access to make changes.";

/**
 * Enforce a read-only token server-side, whatever the client does with the
 * annotations: every tool registered on `server` from here on keeps its
 * listing, but unless it is annotated `readOnlyHint: true` its handler is
 * replaced by a refusal. A tool without annotations counts as a write.
 */
export function refuseWritesOn(server: McpServer): void {
  const register = server.registerTool.bind(server) as (
    name: string,
    config: { annotations?: { readOnlyHint?: boolean } },
    cb: unknown,
  ) => unknown;
  const guarded = (
    name: string,
    config: { annotations?: { readOnlyHint?: boolean } },
    cb: unknown,
  ) =>
    register(
      name,
      config,
      config.annotations?.readOnlyHint === true
        ? cb
        : () => errorResult(READ_ONLY_REFUSAL),
    );
  server.registerTool = guarded as typeof server.registerTool;
  // The deprecated `tool()` API can't carry a config object reliably; no
  // kit tool uses it, so on a read-only server it is simply unavailable.
  server.tool = () => {
    throw new Error("Use registerTool (with annotations) for MCP tools.");
  };
}

/** Build a fresh MCP server with every tool bound to this request's context. */
export function buildMcpServer(ctx: McpToolContext): McpServer {
  const instructions = [
    INSTRUCTIONS,
    ...(ctx.kitUpdates ? [UPDATES_INSTRUCTIONS] : []),
    ...(ctx.extraInstructions ?? []),
  ].join(" ");
  const core = ctx.coreTools !== false;
  const readOnly = ctx.access === "read";
  const baseInstructions = core
    ? instructions
    : (ctx.extraInstructions ?? []).join(" ") ||
      "Tools for the records you have access to.";
  const server = new McpServer(SERVER_INFO, {
    instructions: readOnly
      ? `${baseInstructions} ${READ_ONLY_INSTRUCTIONS}`
      : baseInstructions,
  });
  if (readOnly) refuseWritesOn(server);
  if (core) {
    registerCollectionTools(server, ctx);
    registerContentTools(server, ctx);
    registerChatGptTools(server, ctx);
    registerNotificationTools(server, ctx);
    registerMediaTools(server, ctx);
    registerUpdateTools(server, ctx);
  }
  registerExtraTools(server, ctx);
  return server;
}

/**
 * Handle one MCP HTTP request statelessly (no session store — ideal for
 * serverless). Uses the SDK's Web-standard transport so a Next.js Route
 * Handler's `Request` maps straight to a `Response`. `enableJsonResponse`
 * returns buffered JSON rather than holding an SSE stream open.
 */
export async function handleMcpRequest(
  request: Request,
  ctx: McpToolContext,
): Promise<Response> {
  const server = buildMcpServer(ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
