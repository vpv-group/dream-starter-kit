import type { CollectionBeforeChangeHook } from "payload";
import { APIError } from "payload";

import type { User } from "@acme/cms";
import { namesMetadata, normalizeAuthSettings } from "@acme/app";
import { CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { findAuthUserByEmail } from "~/lib/invites/auth-users";
import { sendSiteInvite } from "~/lib/invites/site-invite";
import { createAdminClient } from "~/lib/supabase/admin";
import { userCan } from "../access";
import {
  builtInBaseOf,
  isStaffRole,
  legacyRolesForRole,
  loadRoles,
  requestedRole,
  roleChangeRefusal,
} from "../access/roles";

/**
 * User invite — runs when an admin creates a row in the `users` collection
 * from the CMS (`/admin` → Users → Create New, or POST /cms-api/users).
 *
 * Sends an invite email (lib/invites: the same sender workspace invites use).
 * It links to the kit's /invite/{token} page, valid for Invite Expiry Days
 * (authentication-settings); Continue there signs them in and /accept-invite
 * sets a password. The hook also gives them the chosen role
 * (`kit_user_roles` via `kit_set_user_role`; Roles & Permissions,
 * docs/ROLES.md): a staff role continues to /admin, a member role is an app
 * user (/welcome sends them to the app). `profiles.is_staff` follows the
 * role's kind in the database. Later role edits go through
 * hooks/sync-user-to-supabase.ts.
 * The new auth user's id is stored as `supabaseUserId` so the SSO bridge
 * (payload/auth/supabase-strategy.ts) finds this row instead of JIT-creating
 * a duplicate on their first visit.
 *
 * Deliberately skipped for the two server-side create paths:
 *  - the SSO bridge's JIT provisioning (it sets `supabaseUserId`), and
 *  - the CMS seed's placeholder author (Local API, no `req.user`).
 *
 * If the email already belongs to an app user, no email is sent — the existing
 * account is linked and its staff access set from the roles instead
 * (re-running a failed invite lands here too, which makes the operation
 * self-healing).
 */
export const inviteUserOnCreate: CollectionBeforeChangeHook<User> = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== "create" || data.supabaseUserId || !req.user) return data;

  const email = typeof data.email === "string" ? data.email.trim() : "";
  if (!email) {
    throw new APIError("An email address is required to invite a user.", 400);
  }

  // Check the role before anyone is emailed (the same rules the database
  // applies when it's set below).
  const role = requestedRole(data) ?? "member";
  const admin = createAdminClient();
  const roles = await loadRoles(admin);
  const refusal = roleChangeRefusal({
    actorRole: (req.user as { role?: string | null }).role,
    actorManagesPeople: userCan(req.user, CORE_PERMISSIONS.people, "all"),
    actorIsTarget: false,
    from: null,
    to: role,
    fromIsStaff: false,
    toIsStaff: isStaffRole(roles, role),
  });
  if (refusal) throw new APIError(refusal, 403);

  // Read with `req` so the lookup joins this operation's transaction.
  const settings = normalizeAuthSettings(
    await req.payload.findGlobal({
      slug: "authentication-settings",
      depth: 0,
      req,
    }),
  );
  const startedAt = Date.now();
  const sent = await sendSiteInvite({
    email,
    role,
    invitedBy:
      (req.user as { supabaseUserId?: string | null }).supabaseUserId ?? null,
    expiryDays: settings.inviteExpiryDays,
    // Picked up by the handle_new_user trigger for the profile display
    // name. The Display Name the admin typed wins: the profile name is
    // mirrored back onto this row later, so sending anything else (or
    // nothing, which falls back to the email's first part) would replace
    // it.
    metadata: inviteMetadata(data),
  });

  let supabaseUserId: string;
  if (sent.delivery === "sent") {
    supabaseUserId = sent.userId;
    await dropRacedMirrorRow(req, supabaseUserId, startedAt);
  } else if (sent.delivery === "send_failed") {
    throw new APIError(
      `Could not send the invite: ${sent.error ?? "unknown error"}`,
      502,
    );
  } else {
    // existing_account: already an app user → link (and set staff access)
    // instead of emailing an invite (an invite would be a confusing "create
    // account" prompt).
    const existing = await findAuthUserByEmail(admin, email).catch(
      (e: unknown) => {
        throw new APIError(e instanceof Error ? e.message : String(e), 502);
      },
    );
    if (!existing) {
      throw new APIError(
        `${email} already has an account, but it could not be looked up to promote it.`,
        502,
      );
    }
    supabaseUserId = existing.id;
    req.payload.logger.info(
      `User invite: ${email} already has an account — linking it without sending an email.`,
    );
  }

  // The role. The profiles row exists by now: handle_new_user fires
  // synchronously on auth.users insert, and kit_set_user_role refuses a
  // missing profile — fail loudly rather than leaving a CMS row whose role
  // and access disagree.
  const { error: roleError } = await admin.rpc("kit_set_user_role", {
    _user: supabaseUserId,
    _role: role,
  });
  if (roleError) {
    throw new APIError(
      `Invited ${email}, but setting their role failed: ${roleError.message}. Re-create the user to retry.`,
      502,
    );
  }
  return {
    ...data,
    role,
    roles: legacyRolesForRole(
      role,
      builtInBaseOf(roles, role),
    ) as User["roles"],
    supabaseUserId,
  };
};

/** Clock slack between this server and the database, for the check below. */
const MIRROR_RACE_SLACK_MS = 60_000;

/**
 * The invite creates the Supabase account, and the `cms-user-sync` job
 * (payload/jobs) mirrors new accounts into this collection. If it runs
 * between the invite and this insert, its row already holds the
 * `supabaseUserId` and the insert fails as a duplicate. That row is seconds
 * old and has only what this create is about to write, so remove it — but
 * only a row made since the invite went out. An older one (a pending account
 * re-invited through Create New) is a real duplicate and still fails, with
 * Payload's own message.
 */
async function dropRacedMirrorRow(
  req: Parameters<CollectionBeforeChangeHook<User>>[0]["req"],
  supabaseUserId: string,
  startedAt: number,
): Promise<void> {
  const { docs } = await req.payload.find({
    collection: "users",
    where: { supabaseUserId: { equals: supabaseUserId } },
    depth: 0,
    limit: 1,
    pagination: false,
    req,
  });
  const row = docs[0];
  if (!row) return;
  if (new Date(row.createdAt).getTime() < startedAt - MIRROR_RACE_SLACK_MS) {
    return;
  }
  await req.payload.delete({ collection: "users", id: row.id, req });
  req.payload.logger.info(
    `User invite: replaced the row the user sync made for ${supabaseUserId} during the invite.`,
  );
}

/** The invite's user metadata: the names the new profile starts with. */
export function inviteMetadata(data: {
  displayName?: string | null;
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}): Record<string, string> | undefined {
  const names = namesMetadata(data);
  const display = [data.displayName, data.name]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .find(Boolean);
  if (!display) return names;
  return { ...names, display_name: display };
}
