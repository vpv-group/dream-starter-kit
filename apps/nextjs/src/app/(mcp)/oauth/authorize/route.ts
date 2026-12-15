import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { issueAuthorizationCode, verifyConsentTicket } from "@acme/mcp";

import { resolveAuthorize } from "~/lib/mcp/authorize";
import {
  getMcpOAuthConfig,
  getMcpStoreClient,
  isMcpEnabled,
} from "~/lib/mcp/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * OAuth 2.1 authorization endpoint.
 *
 * GET: an unauthenticated user is bounced to the app's own /sign-in with this
 * URL as `redirectTo`, then returns here. A signed-in person whose role holds
 * `mcp.use` is sent to the consent page (/oauth/consent), which names the
 * client and where it will send them.
 *
 * POST (the consent page's Allow button): issues the authorization code. It
 * must carry the consent ticket that page embedded (@acme/mcp consent.ts).
 * A session alone never issues a code: anyone can register a client, so a
 * crafted authorize link must not connect an attacker's client as whoever
 * opened it.
 */
export async function GET(req: NextRequest) {
  if (!(await isMcpEnabled()))
    return new NextResponse("Not found", { status: 404 });

  const params = req.nextUrl.searchParams;
  const state = await resolveAuthorize(params);
  switch (state.kind) {
    case "error":
      return text(state.message, state.status);
    case "client-redirect":
      return NextResponse.redirect(state.url);
    case "sign-in": {
      // Reuse the existing sign-in flow; come back to this exact authorize URL.
      const signIn = new URL("/sign-in", req.nextUrl.origin);
      signIn.searchParams.set(
        "redirectTo",
        `/oauth/authorize?${params.toString()}`,
      );
      return NextResponse.redirect(signIn);
    }
    case "ready": {
      const consent = new URL("/oauth/consent", req.nextUrl.origin);
      consent.search = params.toString();
      return NextResponse.redirect(consent);
    }
  }
}

export async function POST(req: NextRequest) {
  if (!(await isMcpEnabled()))
    return new NextResponse("Not found", { status: 404 });

  const form = await req.formData().catch(() => null);
  if (!form) return text("invalid_request: expected a form post", 400);
  const params = new URLSearchParams();
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") params.set(key, value);
  }

  const state = await resolveAuthorize(params);
  switch (state.kind) {
    case "error":
      return text(state.message, state.status);
    case "client-redirect":
      return NextResponse.redirect(state.url, 303);
    case "sign-in":
      return text("access_denied: sign in and try again", 401);
    case "ready": {
      const { jwtSecret } = await getMcpOAuthConfig(req.nextUrl.origin);
      if (
        !verifyConsentTicket(
          jwtSecret,
          params.get("consent_ticket"),
          state.binding,
        )
      ) {
        return text(
          "access_denied: this approval has expired. Start the connection again from your AI assistant.",
          400,
        );
      }
      const redirectUrl = await issueAuthorizationCode(
        getMcpStoreClient(),
        state.validated,
        state.userId,
      );
      return NextResponse.redirect(redirectUrl, 303);
    }
  }
}

function text(message: string, status: number) {
  return new NextResponse(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
