// Server code (service-role client). No `import "server-only"`: the Payload
// config loads it through the Users invite hook, also from the Payload CLI.

import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";

export type InviteDelivery = "sent" | "existing_account" | "send_failed";

/** The kit-owned page every emailed invite links to. */
export function inviteLink(token: string): string {
  return `${getSiteUrl()}/invite/${encodeURIComponent(token)}`;
}

export function joinLink(token: string): string {
  return `${getSiteUrl()}/join/${encodeURIComponent(token)}`;
}

/**
 * Email an invite — the ONE sender for staff/member invites (/admin → Users,
 * lib/invites/site-invite.ts) and workspace invites
 * (lib/workspaces/invite-service.ts).
 *
 * Supabase's "Invite user" template (supabase/templates/invite.html) delivers
 * it and creates the account. The email links to `{{ .RedirectTo }}` — the
 * kit's /invite/{token} page — so the link lasts as long as the kit token
 * (authentication-settings → Invite Expiry Days), not Supabase's one-hour
 * email OTP. A Supabase sign-in token is only minted when the invitee clicks
 * Continue there (lib/invites/start-session.ts).
 *
 * Supabase only sends that template to addresses WITHOUT a confirmed account;
 * for one it refuses (`email_exists`) and this reports `existing_account`
 * (callers link the account or share the link by hand instead).
 */
export async function issueInvite(input: {
  email: string;
  token: string;
  /** User metadata for the template and the new profile. */
  metadata?: Record<string, unknown>;
}): Promise<
  | { delivery: "sent"; userId: string }
  | { delivery: "existing_account" | "send_failed"; error?: string }
> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(
    input.email,
    { redirectTo: inviteLink(input.token), data: input.metadata },
  );
  if (!error) return { delivery: "sent", userId: data.user.id };
  if (error.code === "email_exists" || error.code === "user_already_exists") {
    return { delivery: "existing_account" };
  }
  console.error("[invite] inviteUserByEmail failed", error.message);
  return { delivery: "send_failed", error: error.message };
}
