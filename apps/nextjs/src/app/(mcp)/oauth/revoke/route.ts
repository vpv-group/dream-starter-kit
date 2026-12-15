import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { slidingWindow } from "@acme/config";
import { handleRevocationRequest, OAuthError } from "@acme/mcp";

import {
  getMcpOAuthConfig,
  getMcpOrigin,
  getMcpStoreClient,
  isMcpEnabled,
} from "~/lib/mcp/config";
import { corsJson, corsPreflight, MCP_CORS_HEADERS } from "~/lib/mcp/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Unauthenticated by design (public clients), so rate-limit by IP.
const REVOKE_LIMIT = 30;
const REVOKE_WINDOW_MS = 60_000;
const hitsByIp = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const { allowed, hits } = slidingWindow(
    hitsByIp.get(ip) ?? [],
    Date.now(),
    REVOKE_WINDOW_MS,
    REVOKE_LIMIT,
  );
  hitsByIp.set(ip, hits);
  return !allowed;
}

/**
 * OAuth 2.0 token revocation (RFC 7009), advertised as `revocation_endpoint`.
 * A client disconnects by posting its refresh token (or access token) with
 * its `client_id`; that person's refresh tokens for the client all end, so
 * the client's next refresh fails. An unknown or already revoked token
 * answers 200, as the RFC asks.
 */
export async function POST(req: NextRequest) {
  if (!(await isMcpEnabled())) {
    return new NextResponse("Not found", { status: 404 });
  }
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(ip)) {
    return corsJson(
      { error: "rate_limited", error_description: "Too many requests" },
      { status: 429 },
    );
  }

  let form: URLSearchParams;
  const contentType = req.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      const body = (await req.json()) as Record<string, string>;
      form = new URLSearchParams(body);
    } else {
      form = new URLSearchParams(await req.text());
    }
  } catch {
    return corsJson(
      { error: "invalid_request", error_description: "Malformed request body" },
      { status: 400 },
    );
  }

  try {
    await handleRevocationRequest(
      getMcpStoreClient(),
      await getMcpOAuthConfig(getMcpOrigin(req)),
      form,
    );
    return new NextResponse(null, {
      status: 200,
      headers: { ...MCP_CORS_HEADERS, "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof OAuthError) {
      return corsJson(
        { error: err.error, error_description: err.description },
        { status: err.status },
      );
    }
    throw err;
  }
}

export function OPTIONS() {
  return corsPreflight();
}
