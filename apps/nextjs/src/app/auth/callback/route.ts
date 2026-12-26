import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { readOAuthCallback, safeInternalPath } from "@acme/app";

import { ensureBillingTags, ensureCmsUser } from "~/lib/cms/mirror-user";
import { getSiteUrl } from "~/lib/site-url";
import { createClient } from "~/lib/supabase/server";

/**
 * Only allow internal absolute paths as the post-auth destination, so a crafted
 * `?next=` can't turn the callback into an open redirect. `//evil.com` and
 * `https://evil.com` are rejected; legitimate values are app paths like
 * `/a`.
 */
function safeNext(raw: string | null): string {
  return safeInternalPath(raw) ?? "/a";
}

/**
 * OAuth + magic-link + password-reset callback: exchange the `code` for a
 * session cookie, then redirect to `next`.
 *
 * Redirects are built from `getSiteUrl()` (not the request origin): behind
 * Vercel's proxy `request.url` can carry the internal deployment host, which
 * would bounce the user to the wrong URL after a successful exchange.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const back = readOAuthCallback(searchParams);
  const next = safeNext(searchParams.get("next"));
  const siteUrl = getSiteUrl();

  if (back.kind === "code") {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(back.code);
    if (!error) {
      // Mirror into Payload Users + ensure a default tag (best-effort).
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        await ensureCmsUser({
          id: user.id,
          email: user.email,
          name:
            (user.user_metadata.display_name as string | undefined) ??
            (user.user_metadata.name as string | undefined),
          metadata: user.user_metadata,
        });
        await ensureBillingTags(user.id);
      }
      return NextResponse.redirect(`${siteUrl}${next}`);
    }
  }

  // The trailing "#" drops Supabase's copy of the error from the address:
  // browsers carry a fragment through a redirect, and the page would show it
  // as a second, vaguer message.
  // Closing the provider's page isn't an error to show.
  if (back.kind === "cancelled") {
    return NextResponse.redirect(`${siteUrl}/sign-in#`);
  }
  const reason =
    back.kind === "no-email" || back.kind === "signups-closed"
      ? back.kind
      : "auth_callback";
  return NextResponse.redirect(`${siteUrl}/sign-in?error=${reason}#`);
}
