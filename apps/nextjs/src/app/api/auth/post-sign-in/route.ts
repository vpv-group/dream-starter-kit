import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import type { PostSignInResult } from "@acme/app";
import { slidingWindow } from "@acme/config";

import { runPostSignIn } from "~/lib/auth/post-sign-in";
import { getRequestClient } from "~/lib/supabase/request-client";
import { WORKSPACE_TOKEN_RE } from "~/lib/workspaces/pending-token";

export const dynamic = "force-dynamic";

// Same budget and in-memory trade-off as /api/cms/mirror-self: each call runs
// Payload and service-role queries.
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;
const hitsByUser = new Map<string, number[]>();

/**
 * The native app's `/welcome`: runs the website's after-sign-in steps for the
 * caller and answers where they go (a website path plus the reason, which
 * `nativePostSignInPath` in @acme/app turns into an app screen).
 *
 * Authenticated by the caller's own Bearer token. Body: `{ invite?: string }`,
 * a workspace or site invite token to accept.
 */
export async function POST(req: NextRequest) {
  const auth = await getRequestClient(req);
  if (!auth || auth.user.is_anonymous) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const { user, supabase } = auth;

  const { allowed, hits } = slidingWindow(
    hitsByUser.get(user.id) ?? [],
    Date.now(),
    RATE_WINDOW_MS,
    RATE_LIMIT,
  );
  hitsByUser.set(user.id, hits);
  if (!allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429 },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    invite?: unknown;
  } | null;
  const invite = body?.invite;

  const outcome = await runPostSignIn({
    supabase,
    user,
    requestToken:
      typeof invite === "string" && WORKSPACE_TOKEN_RE.test(invite)
        ? { kind: "invite", value: invite }
        : null,
  });
  if (!outcome.ready) {
    return NextResponse.json(
      { error: "The database is still being set up. Try again shortly." },
      { status: 503, headers: { "Retry-After": "8" } },
    );
  }
  const result: PostSignInResult = {
    path: outcome.path,
    reason: outcome.reason,
    signupCompleted: outcome.signupCompleted,
  };
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
