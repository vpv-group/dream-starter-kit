import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { protectedResourceMetadata } from "@acme/mcp";

import { getMcpOrigin, isMcpEnabled } from "~/lib/mcp/config";
import { corsJson, corsPreflight } from "~/lib/mcp/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * RFC 9728 — tells MCP clients which authorization server protects /mcp.
 * Served at the root (`/.well-known/oauth-protected-resource`) and, for
 * clients that insert the resource path (RFC 9728 §3.1), at
 * `/.well-known/oauth-protected-resource/mcp`.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  if (!(await isMcpEnabled()))
    return new NextResponse("Not found", { status: 404 });
  const { path = [] } = await params;
  if (path.length > 0 && path.join("/") !== "mcp") {
    return new NextResponse("Not found", { status: 404 });
  }
  return corsJson(protectedResourceMetadata(getMcpOrigin(req)));
}

export function OPTIONS() {
  return corsPreflight();
}
