import "server-only";

import type { User } from "@supabase/supabase-js";

import { createAdminClient } from "~/lib/supabase/admin";
import { createClient } from "~/lib/supabase/server";

/**
 * Sign the invitee in from a valid kit invite (/invite/{token}/continue).
 *
 * The emailed link carries only the kit token, which lasts Invite Expiry
 * Days. When the invitee clicks Continue, this mints a Supabase sign-in token
 * with the admin API (no email is sent) and verifies it at once on the
 * server client, which sets the session cookies. The Supabase token exists
 * for one request, so its one-hour expiry no longer limits the invite.
 * Holding the emailed kit token is the same proof of the address that
 * Supabase's own invite link was.
 */
export async function startInviteSession(
  user: Pick<User, "email" | "email_confirmed_at">,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!user.email) return { ok: false, error: "no_email" };
  const admin = createAdminClient();
  // An account the invite created is still unconfirmed: "invite" confirms it.
  // One that was confirmed (e.g. an earlier click that never set a password)
  // signs in with a magic link instead.
  const type = user.email_confirmed_at ? "magiclink" : "invite";
  const { data, error } = await admin.auth.admin.generateLink({
    type,
    email: user.email,
  });
  if (error) return { ok: false, error: error.message };

  const supabase = await createClient();
  const { data: verified, error: verifyError } = await supabase.auth.verifyOtp({
    type,
    token_hash: data.properties.hashed_token,
  });
  if (verifyError) return { ok: false, error: verifyError.message };
  // Without a session the next page (/accept-invite) would call the link dead.
  if (!verified.session) return { ok: false, error: "no_session" };
  return { ok: true };
}
