import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import type { PostAuthInput } from "@acme/app";

import { runPostSignIn } from "~/lib/auth/post-sign-in";
import { getSiteUrl } from "~/lib/site-url";
import { createClient } from "~/lib/supabase/server";
import {
  decodePendingToken,
  PENDING_TOKEN_COOKIE,
  WORKSPACE_TOKEN_RE,
} from "~/lib/workspaces/pending-token";

/**
 * Post-auth landing. `runPostSignIn` (lib/auth/post-sign-in.ts) gathers the
 * inputs and decides per the PURE `resolvePostAuthDestination` in @acme/app
 * (docs/WORKSPACES.md → Routing); the native app runs the same code through
 * `POST /api/auth/post-sign-in`. Consumer mode (the default account model) routes
 * exactly as before; Teams/Both add the workspace branches (accept an invite
 * token, resume onboarding, Name your workspace, the hybrid question).
 *
 * Routes by role first. Staff land in the CMS: the FIRST staff
 * login ever (the founder, flagged `profiles.is_staff` by the
 * `handle_new_user` trigger) goes through the CMS setup flow so demo content
 * is seeded behind the shadcn progress bar IMMEDIATELY after the account is
 * created; once the CMS is seeded, staff go STRAIGHT to `/admin` — the
 * `/cms-setup` progress screen is a one-time founder experience, never shown
 * on subsequent sign-ins or to later staff accounts. Everyone else goes to
 * `/a`.
 *
 * Reached as a hard navigation right after password sign-up/sign-in, and as
 * the OAuth callback `next` for the auth pages. Idempotent either way:
 * `/cms-setup` itself also no-ops (and forwards to `/admin`) if it's ever
 * reached with the CMS already seeded.
 *
 * Redirects are built from `getSiteUrl()` (not `request.url`): behind Vercel's
 * proxy `request.url` can carry the internal deployment host. Mirrors
 * `/auth/callback`.
 */
export const dynamic = "force-dynamic";

/**
 * Shown (503 + auto-refresh) while the database behind a brand-new deploy is
 * still being provisioned. The page re-requests /welcome every few seconds;
 * combined with `ensureDbProvisioned` in runPostSignIn, the founder's sign-up completes
 * by itself as soon as the database accepts connections — no manual steps, no
 * dead-end error page.
 */
function databaseNotReadyResponse(): NextResponse {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <meta http-equiv="refresh" content="8" />
    <title>Finishing setup…</title>
    <style>
      body { font: 16px/1.6 system-ui, sans-serif; margin: 0; min-height: 100vh;
             display: flex; align-items: center; justify-content: center;
             background: #ffffff; color: #101524; }
      main { max-width: 26rem; padding: 2rem; text-align: center; }
      h1 { font-size: 1.25rem; margin: 0 0 .5rem; }
      p { margin: .5rem 0; color: #414856; }
      .spin { width: 1.5rem; height: 1.5rem; margin: 0 auto 1rem;
              border: 2px solid #e3e6ec; border-top-color: #101524;
              border-radius: 50%; animation: s 1s linear infinite; }
      @keyframes s { to { transform: rotate(360deg); } }
      a { color: inherit; }
      @media (prefers-color-scheme: dark) {
        body { background: #090c14; color: #f2f3f7; }
        p { color: #c6cbd3; }
        .spin { border-color: #292e38; border-top-color: #f2f3f7; }
      }
    </style>
  </head>
  <body>
    <main>
      <div class="spin" aria-hidden="true"></div>
      <h1>Finishing setup…</h1>
      <p>Your database is still being provisioned. This page retries
         automatically — a fresh project usually takes under a minute.</p>
      <p>If it doesn't resolve, check <a href="/api/health/db">/api/health/db</a>
         and the README's Deploy section.</p>
    </main>
  </body>
</html>`;
  return new NextResponse(html, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Retry-After": "8",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * An invite or join-link token from the query (?invite= / ?join=), else from
 * the pending-token cookie that /invite/[token]/continue and
 * /join/[token]/continue set before sign-in (it survives the emailed-link hop).
 */
function readToken(request: NextRequest): PostAuthInput["token"] {
  const params = new URL(request.url).searchParams;
  const invite = params.get("invite");
  if (invite && WORKSPACE_TOKEN_RE.test(invite)) {
    return { kind: "invite", value: invite };
  }
  const join = params.get("join");
  if (join && WORKSPACE_TOKEN_RE.test(join))
    return { kind: "join", value: join };
  return decodePendingToken(request.cookies.get(PENDING_TOKEN_COOKIE)?.value);
}

/** Redirect, clearing the pending-token cookie once it has been handled. */
function redirectTo(url: string, clearToken: boolean): NextResponse {
  const res = NextResponse.redirect(url);
  if (clearToken) res.cookies.delete(PENDING_TOKEN_COOKIE);
  return res;
}

export async function GET(request: NextRequest) {
  const siteUrl = getSiteUrl();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // An anonymous session is not an account: nothing to mirror or route.
  if (!user || user.is_anonymous) {
    return NextResponse.redirect(`${siteUrl}/sign-in`);
  }
  const hadTokenCookie = request.cookies.has(PENDING_TOKEN_COOKIE);

  const outcome = await runPostSignIn({
    supabase,
    user,
    requestToken: readToken(request),
  });
  // Auto-refreshing holding page: each refresh re-enters this handler, which
  // keeps retrying until the database comes up — the founder's first sign-in
  // completes on its own instead of dead-ending.
  if (!outcome.ready) return databaseNotReadyResponse();

  return redirectTo(
    `${siteUrl}${outcome.path}`,
    // The name step returns here, and still needs the invite.
    outcome.reason !== "signup-step" &&
      (hadTokenCookie || outcome.reason === "token-failed"),
  );
}
