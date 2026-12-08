import "server-only";

import type { ModPublicRouteTable, ModRouteTable } from "@acme/mod-kit/server";

/** Authed + rate-limited by the host dispatcher (golden rule #6). */
export const routes: ModRouteTable = {
  "GET /ping": (_req, ctx) => Response.json({ ok: true, user: ctx.user.id }),
};

/** Unauthenticated routes (cron, API keys) — each authenticates itself. */
export const publicRoutes: ModPublicRouteTable = {};

// MCP tools for /mcp (manifest `server.mcp`; src/server/mcp).
export { mcp } from "./mcp";
