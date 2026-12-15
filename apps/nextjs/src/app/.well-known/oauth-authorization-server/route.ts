import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { authorizationServerMetadata } from "@acme/mcp";

import { getMcpOrigin, isMcpEnabled } from "~/lib/mcp/config";
import { corsJson, corsPreflight } from "~/lib/mcp/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * RFC 8414 — advertises the OAuth endpoints, PKCE (S256), and DCR. The issuer
 * is the origin itself (no path), so only the root document exists.
 */
export async function GET(req: NextRequest) {
  if (!(await isMcpEnabled()))
    return new NextResponse("Not found", { status: 404 });
  return corsJson(authorizationServerMetadata(getMcpOrigin(req)));
}

export function OPTIONS() {
  return corsPreflight();
}
