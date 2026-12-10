import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { findAuthUserByEmail, getAuthUserById } from "~/lib/invites/auth-users";
import { previewSiteInvite } from "~/lib/invites/site-invite";
import { startInviteSession } from "~/lib/invites/start-session";
import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";
import { createClient } from "~/lib/supabase/server";
import {
  encodePendingToken,
  PENDING_TOKEN_COOKIE,
  PENDING_TOKEN_MAX_AGE,
  WORKSPACE_TOKEN_RE,
} from "~/lib/workspaces/pending-token";

/**
 * Remember the invite in an httpOnly cookie, then: signed in → /welcome
 * (accepts it); signed out → the locked-email sign-in (JoinSignIn), or a
 * plain sign-in with ?other=1 ("Sign in with another account"). The cookie
 * survives the emailed magic-link / code hop that ends at /welcome.
 *
 * An account the invite itself created has no password yet, so instead of
 * the sign-in the Continue button (a POST; a GET never signs anyone in) signs
 * it in from the invite (lib/invites/start-session.ts)
 * and sends it to /accept-invite to set one: a workspace invite while the
 * account is unconfirmed, a site invite (/admin → Users) while the invite is
 * valid. The kit token is the only thing that expires (Invite Expiry Days).
 */
export const dynamic = "force-dynamic";

interface Ctx {
  params: Promise<{ token: string }>;
}

/** Links ("Sign in with another account", an old email): never signs in. */
export async function GET(req: NextRequest, ctx: Ctx) {
  return handle(req, ctx, false);
}

/** The Continue button: the only request that may sign the invitee in. */
export async function POST(req: NextRequest, ctx: Ctx) {
  return handle(req, ctx, true);
}

async function handle(req: NextRequest, { params }: Ctx, mayMint: boolean) {
  const { token } = await params;
  // After a POST the browser must GET the next page (303, not 307).
  const redirect = (url: string) => NextResponse.redirect(url, 303);
  const landing = (t: string) =>
    `${getSiteUrl()}/invite/${encodeURIComponent(t)}`;
  // Only a real navigation may act. The client router's prefetch / RSC fetch
  // of a link to this handler would otherwise run it in the background and
  // answer late with signed-out cookies that wipe the session a click just
  // set.
  if (
    req.headers.has("next-router-prefetch") ||
    req.headers.has("rsc") ||
    (req.headers.get("sec-purpose") ?? req.headers.get("purpose") ?? "")
      .toLowerCase()
      .includes("prefetch")
  ) {
    return new NextResponse(null, { status: 204 });
  }
  const siteUrl = getSiteUrl();
  if (!WORKSPACE_TOKEN_RE.test(token)) {
    return redirect(landing(token));
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const signedOut = !user || user.is_anonymous;
  const setPassword = `${siteUrl}/accept-invite?redirect_to=${encodeURIComponent(`/invite/${token}`)}`;

  let target = `${siteUrl}/welcome`;
  const { data: wsRows } = await supabase.rpc("invitation_preview", {
    _token: token,
  });
  const found = wsRows?.[0];
  const wsPreview = found && found.status !== "not_found" ? found : undefined;

  if (!wsPreview) {
    // Not a workspace invite: a site invite (/admin → Users), or unknown.
    const site = await previewSiteInvite(token);
    if (site?.status !== "valid") {
      return redirect(landing(token));
    }
    if (!signedOut) {
      // Signed in: /welcome accepts it for the invited account only.
      if (user.id !== site.userId) {
        return redirect(landing(token));
      }
      return withPendingToken(redirect(target), token, siteUrl);
    }
    // A GET never signs anyone in: back to the page with the Continue button.
    if (!mayMint) return redirect(landing(token));
    const admin = createAdminClient();
    const invitee = site.userId
      ? await getAuthUserById(admin, site.userId)
      : await findAuthUserByEmail(admin, site.email);
    const session = invitee
      ? await startInviteSession(invitee)
      : { ok: false as const, error: "no_account" };
    if (!session.ok) {
      console.warn("[invite] site invite sign-in failed", session.error);
      target = `${siteUrl}/sign-in?${new URLSearchParams({ email: site.email }).toString()}`;
    } else {
      target = setPassword;
    }
    return withPendingToken(redirect(target), token, siteUrl);
  }

  if (
    mayMint &&
    signedOut &&
    wsPreview.status === "valid" &&
    wsPreview.email &&
    !req.nextUrl.searchParams.has("other")
  ) {
    // A new account the workspace invite created: sign it in from the
    // invite and set a password, instead of a sign-in it can't complete.
    const invitee = await findAuthUserByEmail(
      createAdminClient(),
      wsPreview.email,
    ).catch(() => null);
    if (invitee && !invitee.email_confirmed_at) {
      const session = await startInviteSession(invitee);
      if (session.ok) {
        return withPendingToken(redirect(setPassword), token, siteUrl);
      }
      console.warn("[invite] workspace invite sign-in failed", session.error);
    }
  }

  if (signedOut) {
    const query = new URLSearchParams({ invite: "1" });
    if (wsPreview.org_name) query.set("ws", wsPreview.org_name);
    if (wsPreview.email && !req.nextUrl.searchParams.has("other")) {
      query.set("email", wsPreview.email);
    }
    target = `${siteUrl}/sign-in?${query.toString()}`;
  }

  return withPendingToken(redirect(target), token, siteUrl);
}

/** Remember the invite for /welcome (it survives emailed sign-in hops). */
function withPendingToken(
  res: NextResponse,
  token: string,
  siteUrl: string,
): NextResponse {
  res.cookies.set(
    PENDING_TOKEN_COOKIE,
    encodePendingToken({ kind: "invite", value: token }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: siteUrl.startsWith("https://"),
      path: "/",
      maxAge: PENDING_TOKEN_MAX_AGE,
    },
  );
  return res;
}
