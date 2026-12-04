import type { CollectionBeforeChangeHook } from "payload";
import { APIError } from "payload";

import type { User } from "@acme/cms";
import { CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";
import { userCan } from "../access";
import {
  builtInBaseOf,
  legacyRolesForRole,
  loadRoles,
  roleChangeRefusal,
} from "../access/roles";

/**
 * User invite — runs when an admin creates a row in the `users` collection
 * from the CMS (`/admin` → Users → Create New, or POST /cms-api/users).
 *
 * Sends a Supabase invite email (the invitee clicks it, lands on
 * /accept-invite and sets a password) and gives them the chosen role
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
  const role =
    typeof data.role === "string" && data.role.trim()
      ? data.role.trim()
      : "member";
  const refusal = roleChangeRefusal({
    actorRole: (req.user as { role?: string | null }).role,
    actorManagesPeople: userCan(req.user, CORE_PERMISSIONS.people, "all"),
    actorIsTarget: false,
    from: null,
    to: role,
  });
  if (refusal) throw new APIError(refusal, 403);

  const admin = createAdminClient();
  const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(
    email,
    {
      // Invite links carry their tokens in the URL hash (implicit flow — there
      // is no PKCE state for an admin-generated link), so they're handled by
      // the client-side /accept-invite page, not /auth/callback.
      redirectTo: `${getSiteUrl()}/accept-invite`,
      // Picked up by the handle_new_user trigger for the profile display
      // name. The Display Name the admin typed wins: the profile name is
      // mirrored back onto this row later, so sending anything else (or
      // nothing, which falls back to the email's first part) would replace
      // it.
      data: inviteMetadata(data),
    },
  );

  let supabaseUserId: string;
  if (error) {
    if (error.code !== "email_exists") {
      throw new APIError(`Could not send the invite: ${error.message}`, 502);
    }
    // Already an app user → link (and set staff access) instead of emailing
    // an invite (an invite would be a confusing "create account" prompt).
    const existing = await findAuthUserByEmail(admin, email);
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
  } else {
    supabaseUserId = invited.user.id;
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
  const roles = await loadRoles(admin);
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

/** The invite's user metadata: the name the new profile starts with. */
export function inviteMetadata(data: {
  displayName?: string | null;
  name?: string | null;
}): { display_name: string } | undefined {
  for (const value of [data.displayName, data.name]) {
    const name = typeof value === "string" ? value.trim() : "";
    if (name) return { display_name: name };
  }
  return undefined;
}

/**
 * Look up an auth user by email via the admin API. Paged scan — O(users), fine
 * at starter-kit scale; swap for a `profiles` email mirror if it ever matters.
 */
async function findAuthUserByEmail(
  admin: ReturnType<typeof createAdminClient>,
  email: string,
) {
  const target = email.toLowerCase();
  const perPage = 200;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw new APIError(error.message, 502);
    const match = data.users.find((u) => u.email?.toLowerCase() === target);
    if (match) return match;
    if (data.users.length < perPage) return null;
  }
}
