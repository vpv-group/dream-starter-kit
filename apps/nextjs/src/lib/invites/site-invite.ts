// Server code (service-role client). No `import "server-only"`: the Payload
// config loads it through the Users invite hook, also from the Payload CLI.

import type { InviteDelivery } from "./issue-invite";
import { createAdminClient } from "~/lib/supabase/admin";
import { issueInvite } from "./issue-invite";
import { hashInviteToken, inviteExpiresAt, newInviteToken } from "./tokens";

/**
 * Site invites: accounts invited from /admin → Users (staff or member roles).
 * Stored in `public.site_invitations` (server-only, deny-all RLS — only this
 * service-role client touches it); emailed through `issueInvite`, the same
 * sender workspace invites use, so both link to /invite/{token} and both last
 * Invite Expiry Days.
 */

export type SiteInviteStatus = "valid" | "expired" | "revoked" | "used";

export interface SiteInvitePreview {
  status: SiteInviteStatus;
  email: string;
  userId: string | null;
  roleKey: string;
  roleName: string;
  expiresAt: string;
}

interface SiteInviteRow {
  id: string;
  email: string;
  user_id: string | null;
  role_key: string;
  status: "pending" | "accepted" | "revoked";
  expires_at: string;
}

const TABLE = "site_invitations";

/**
 * Write a fresh invite for `email` (rotating any pending one, whose link stops
 * working) and email it. On anything but `sent` the previous invite is put
 * back, so a failed resend never kills a link that still worked.
 */
export async function sendSiteInvite(input: {
  email: string;
  role: string;
  invitedBy: string | null;
  expiryDays: number;
  metadata?: Record<string, unknown>;
}): Promise<
  | { delivery: "sent"; userId: string }
  | { delivery: Exclude<InviteDelivery, "sent">; error?: string }
> {
  const admin = createAdminClient();
  const email = input.email.trim();

  const { data: previous } = await admin
    .from(TABLE)
    .select("id")
    .ilike("email", escapeLike(email))
    .eq("status", "pending");
  const previousIds = (previous ?? []).map((r) => r.id);
  if (previousIds.length) {
    await admin.from(TABLE).update({ status: "revoked" }).in("id", previousIds);
  }

  const token = newInviteToken();
  const { data: row, error: insertError } = await admin
    .from(TABLE)
    .insert({
      email,
      role_key: input.role,
      token_hash: hashInviteToken(token),
      invited_by: input.invitedBy,
      expires_at: inviteExpiresAt(input.expiryDays),
    })
    .select("id")
    .single();
  if (insertError) {
    await restore(previousIds);
    return { delivery: "send_failed", error: insertError.message };
  }

  const result = await issueInvite({
    email,
    token,
    metadata: {
      ...input.metadata,
      invite_expiry_days: input.expiryDays,
      // The site copy: clear workspace copy an earlier workspace invite may
      // have left on a pending account (issue-invite.ts merges metadata).
      invited_to_workspace: null,
      invited_by_name: null,
    },
  });
  if (result.delivery === "sent") {
    await admin.from(TABLE).update({ user_id: result.userId }).eq("id", row.id);
    return result;
  }

  await admin.from(TABLE).delete().eq("id", row.id);
  await restore(previousIds);
  return result;

  async function restore(ids: string[]) {
    if (!ids.length) return;
    await admin.from(TABLE).update({ status: "pending" }).in("id", ids);
  }
}

/** Look an emailed token up for /invite/{token}. Null when unknown. */
export async function previewSiteInvite(
  token: string,
  now = new Date(),
): Promise<SiteInvitePreview | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from(TABLE)
    .select("id, email, user_id, role_key, status, expires_at")
    .eq("token_hash", hashInviteToken(token))
    .maybeSingle();
  const row = data as SiteInviteRow | null;
  if (!row) return null;

  const { data: role } = await admin
    .from("kit_roles")
    .select("label")
    .eq("key", row.role_key)
    .maybeSingle();

  return {
    status: siteInviteStatus(row, now),
    email: row.email,
    userId: row.user_id,
    roleKey: row.role_key,
    roleName: role?.label ?? row.role_key,
    expiresAt: row.expires_at,
  };
}

export function siteInviteStatus(
  row: Pick<SiteInviteRow, "status" | "expires_at">,
  now = new Date(),
): SiteInviteStatus {
  if (row.status === "accepted") return "used";
  if (row.status === "revoked") return "revoked";
  return new Date(row.expires_at).getTime() <= now.getTime()
    ? "expired"
    : "valid";
}

/**
 * Mark the invite accepted once its account is signed in (/welcome). Only
 * the invited account can accept it; returns whether `token` was a site
 * invite at all, so /welcome knows not to treat it as a workspace token.
 */
export async function acceptSiteInvite(
  token: string,
  userId: string,
): Promise<{ isSiteInvite: boolean; accepted: boolean }> {
  const admin = createAdminClient();
  const { data } = await admin
    .from(TABLE)
    .select("id, email, user_id, role_key, status, expires_at")
    .eq("token_hash", hashInviteToken(token))
    .maybeSingle();
  const row = data as SiteInviteRow | null;
  if (!row) return { isSiteInvite: false, accepted: false };
  if (row.user_id !== userId || siteInviteStatus(row) !== "valid") {
    return { isSiteInvite: true, accepted: false };
  }
  const { error } = await admin
    .from(TABLE)
    .update({ status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", "pending");
  return { isSiteInvite: true, accepted: !error };
}

/** `ilike` treats % and _ as wildcards; match the address literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
