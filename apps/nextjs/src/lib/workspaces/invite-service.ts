import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";
import type { InviteResult } from "@acme/app";
import { workspaceErrorMessage } from "@acme/app";

import type { InviteDelivery } from "~/lib/invites/issue-invite";
import { inviteLink, issueInvite } from "~/lib/invites/issue-invite";
import { getAuthSettings, getBranding } from "~/lib/payload";

export type InviteRole = "owner" | "admin" | "member";

export interface InviteOutcome {
  email: string;
  result: InviteResult;
  /** Only for `existing_account`: a link the inviter can share by hand. */
  link?: string;
}

export class InviteError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Invite people to a workspace AS the caller, then email each new token.
 *
 * `create_invitations` (SQL) decides who may: the workspace's owners/admins
 * (member or admin invites, ~50 a day), or staff (any role, including
 * `owner`, no daily cap). Shared by POST /api/workspaces/:id/invitations and
 * the module host service (`ctx.host.workspaces.invite`).
 */
export async function inviteToWorkspace(
  supabase: SupabaseClient<Database>,
  callerId: string,
  input: { orgId: string; emails: string[]; role: InviteRole },
): Promise<InviteOutcome[]> {
  const [settings, branding] = await Promise.all([
    getAuthSettings(),
    getBranding(),
  ]);

  const { data: rows, error } = await supabase.rpc("create_invitations", {
    _org: input.orgId,
    _emails: input.emails,
    _role: input.role,
    _expires_days: settings.inviteExpiryDays,
  });
  if (error) {
    throw new InviteError(
      workspaceErrorMessage(error, settings.workspaceLabel),
      error.message,
      error.message === "not_allowed" ? 403 : 400,
    );
  }

  // Staff aren't members, so they can't read the workspace's row under RLS:
  // staff_workspaces gives the name; members read it directly.
  const [orgName, { data: inviter }] = await Promise.all([
    workspaceName(supabase, input.orgId),
    supabase
      .from("profiles")
      .select("display_name")
      .eq("id", callerId)
      .maybeSingle(),
  ]);

  const results: InviteOutcome[] = [];
  for (const row of rows) {
    if (row.result !== "invited") {
      results.push({
        email: row.invite_email,
        result: row.result as InviteResult,
      });
      continue;
    }
    const delivery = await sendWorkspaceInvite({
      email: row.invite_email,
      token: row.invite_token,
      workspaceName: orgName ?? settings.workspaceLabel,
      inviterName: inviter?.display_name ?? null,
      appName: branding.appName,
      expiryDays: settings.inviteExpiryDays,
    });
    results.push(
      delivery === "existing_account"
        ? {
            email: row.invite_email,
            result: delivery,
            link: inviteLink(row.invite_token),
          }
        : { email: row.invite_email, result: delivery },
    );
  }
  return results;
}

/** A workspace's name for members (RLS) or staff (staff_workspaces). */
export async function workspaceName(
  supabase: SupabaseClient<Database>,
  orgId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", orgId)
    .maybeSingle();
  if (data?.name) return data.name;
  const { data: staffRows } = await supabase.rpc("staff_workspaces", {
    _ids: [orgId],
    _limit: 1,
  });
  return staffRows?.[0]?.name ?? null;
}

/**
 * Email a workspace invite through the shared invite sender
 * (lib/invites/issue-invite.ts). The template switches to workspace copy
 * when this metadata is present, and the link opens /invite/{token}, valid
 * for Invite Expiry Days. Supabase only sends it to addresses WITHOUT an
 * account; for an existing account this reports `existing_account`: the
 * invite still shows up for them in-app (the "You've been invited" screen and
 * the workspace switcher), and the admin gets a copyable link.
 * Permission checks already ran in create_invitations / resend_invitation.
 */
export async function sendWorkspaceInvite(input: {
  email: string;
  token: string;
  workspaceName: string;
  inviterName: string | null;
  appName: string;
  expiryDays: number;
}): Promise<InviteDelivery> {
  const result = await issueInvite({
    email: input.email,
    token: input.token,
    metadata: {
      invited_to_workspace: input.workspaceName,
      invited_by_name: input.inviterName ?? undefined,
      app_name: input.appName,
      invite_expiry_days: input.expiryDays,
    },
  });
  return result.delivery;
}
