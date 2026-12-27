import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import type { McpToolContext } from "@acme/mcp";
import { slidingWindow } from "@acme/config";
import {
  handleMcpRequest,
  issuerIdentifier,
  resourceIdentifier,
  scopeAccess,
  verifyAccessToken,
} from "@acme/mcp";

import {
  getMcpOAuthConfig,
  getMcpOrigin,
  isMcpEnabled,
} from "~/lib/mcp/config";
import { corsPreflight, MCP_CORS_HEADERS } from "~/lib/mcp/http";
import { buildCallerMcpContext } from "~/lib/mcp/staff-context";

// MCP tool calls chain Payload Local API ops on a small pool; give them room.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Per-user budget for the cost-bearing MCP surface (golden rule #6: authed AND
// rate-limited). The intended client is an autonomous LLM loop, and tools like
// generate_media hit the AI Gateway, so an unbounded token could burn spend with
// only function-duration as a brake. In-memory per instance, same trade-off as
// the module dispatcher — swap for Redis/Upstash in prod for a global limit.
const MCP_RATE_LIMIT = 60;
const MCP_RATE_WINDOW_MS = 60_000;
const mcpHitsByUser = new Map<string, number[]>();

function mcpRateLimit(userId: string): boolean {
  const now = Date.now();
  const { allowed, hits } = slidingWindow(
    mcpHitsByUser.get(userId) ?? [],
    now,
    MCP_RATE_WINDOW_MS,
    MCP_RATE_LIMIT,
  );
  mcpHitsByUser.set(userId, hits);
  return allowed;
}

/** 401 with the WWW-Authenticate header that triggers the client's OAuth flow. */
function unauthorized(origin: string): NextResponse {
  return new NextResponse(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: {
      ...MCP_CORS_HEADERS,
      "Content-Type": "application/json",
      "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
    },
  });
}

/**
 * Verify the bearer token and resolve the caller (staff, or a Partner user —
 * docs/ROLES.md) and what the token's scope allows. Returns the tool
 * context, or a Response (401/403) to short-circuit.
 */
async function authenticate(
  req: NextRequest,
  origin: string,
): Promise<McpToolContext | NextResponse> {
  const authHeader = req.headers.get("authorization") ?? "";
  const match = /^Bearer (.+)$/i.exec(authHeader);
  if (!match) return unauthorized(origin);

  const { jwtSecret } = await getMcpOAuthConfig(origin);
  let supabaseUserId: string;
  let scope: string;
  try {
    const claims = await verifyAccessToken({
      secret: jwtSecret,
      issuer: issuerIdentifier(origin),
      audience: resourceIdentifier(origin),
      token: match[1] ?? "",
    });
    supabaseUserId = claims.sub;
    scope = claims.scope;
  } catch {
    return unauthorized(origin);
  }

  const ctx = await buildCallerMcpContext(supabaseUserId);
  if (!ctx) {
    console.warn(
      `[mcp] refused ${supabaseUserId}: signed in, but their role can't use the MCP server or their Users entry is in the trash`,
    );
    return new NextResponse(
      JSON.stringify({
        error: "forbidden",
        error_description:
          "This account can't use the MCP server (it needs a role with Connect an AI assistant).",
      }),
      {
        status: 403,
        headers: { ...MCP_CORS_HEADERS, "Content-Type": "application/json" },
      },
    );
  }
  // An mcp:read token runs only the tools annotated read-only (@acme/mcp
  // refuses the rest); tokens from before scopes carry `mcp` = read and change.
  return { ...ctx, access: scopeAccess(scope) };
}

async function dispatch(req: NextRequest): Promise<Response> {
  const origin = getMcpOrigin(req);
  if (!(await isMcpEnabled()))
    return new NextResponse("Not found", { status: 404 });

  const auth = await authenticate(req, origin);
  if (auth instanceof NextResponse) return auth;

  // Rate-limit per authenticated staff user (their Payload id is stable).
  if (!mcpRateLimit(String(auth.user.id))) {
    return new NextResponse(
      JSON.stringify({
        error: "rate_limited",
        error_description: "Too many requests. Try again shortly.",
      }),
      {
        status: 429,
        headers: {
          ...MCP_CORS_HEADERS,
          "Content-Type": "application/json",
          "Retry-After": String(Math.ceil(MCP_RATE_WINDOW_MS / 1000)),
        },
      },
    );
  }

  const res = await handleMcpRequest(req, auth);
  // Attach CORS headers to the transport's response.
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(MCP_CORS_HEADERS)) headers.set(k, v);
  return new NextResponse(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export {
  dispatch as GET,
  dispatch as POST,
  dispatch as DELETE,
  corsPreflight as OPTIONS,
};
