import type { CollectionBeforeChangeHook } from "payload";
import { APIError } from "payload";

import type { User } from "@acme/cms";
import { CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

// Relative (not `~/`) so the unit test can vi.mock it.
import { createAdminClient } from "../../lib/supabase/admin";
import { userCan } from "../access";
import {
  builtInBaseOf,
  isStaffRole,
  legacyRolesForRole,
  loadRoles,
  requestedRole,
  roleChangeRefusal,
} from "../access/roles";

/** `req.context` flag: set by server-side writers whose values came FROM Supabase. */
export const SKIP_SUPABASE_SYNC = "skipSupabaseSync";

const norm = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

/**
 * Write-through for admin edits on `/admin/collections/users/:id` — keeps
 * Supabase (the identity source) in step with what staff change in the CMS:
 *
 *  - `email` → `auth.admin.updateUserById(id, { email, email_confirm: true })`.
 *    An admin edit is trusted, so it applies immediately and skips the
 *    double-confirm emails a member's own change goes through (see
 *    docs/AUTH.md → Account settings). The `on_auth_user_updated` trigger
 *    mirrors it into `profiles.email`. Only `admin` may edit the field
 *    (field access in collections/Users.ts).
 *  - `displayName` / `phone` / `jobTitle` → `profiles.display_name / phone /
 *    title` (service role — the same columns the member edits on /profile) and
 *    `user_metadata.display_name / phone` (the app's sidebar + menus read it;
 *    GoTrue merges user_metadata).
 *  - `firstName` / `lastName` → `profiles.first_name / last_name`. The database
 *    then updates a display name the person never chose, and it's copied back
 *    here so both show the same.
 *  - `role` → `public.kit_user_roles` through `kit_set_user_role` (Roles &
 *    Permissions, docs/ROLES.md). The role is the single control for what a
 *    person can do; `profiles.is_staff` follows its kind (a database
 *    trigger) and the legacy `roles[]` is rewritten from it here. People
 *    managers may change roles; only owners grant or remove Owner and Admin,
 *    and nobody but an owner changes their own role (the same rules the
 *    RPC enforces). There is always an owner while anyone else is staff.
 *
 * Passwords never live in the CMS — they're set from Change Password
 * (components/users/ChangePassword.tsx → /api/cms/user-password).
 *
 * Runs as `beforeChange` so a Supabase failure (e.g. the email is taken)
 * aborts the save with an admin toast instead of leaving the two out of sync.
 * Skipped for creates (the invite hook owns those), for server-side writes
 * with no `req.user` (SSO bridge, signup mirror, seed), for writes flagged
 * `context.skipSupabaseSync` (values that came from Supabase in the first
 * place — lib/cms/mirror-user.ts), and for rows not linked to a Supabase user.
 */
export const syncUserToSupabase: CollectionBeforeChangeHook<User> = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  if (operation !== "update" || !req.user) return data;
  if (req.context[SKIP_SUPABASE_SYNC]) return data;
  const supabaseUserId = norm(originalDoc?.supabaseUserId);
  if (!supabaseUserId || originalDoc?.deletedAt) return data;

  // `data` may be partial (REST/Local API PATCH): a key that's absent wasn't
  // edited, so only diff the keys the caller actually sent.
  const changed = (
    key:
      "email" | "displayName" | "phone" | "jobTitle" | "firstName" | "lastName",
  ) => key in data && norm(data[key]) !== norm(originalDoc?.[key]);

  const emailChanged =
    changed("email") &&
    norm(data.email)?.toLowerCase() !== norm(originalDoc?.email)?.toLowerCase();
  const nameChanged = changed("displayName");
  const phoneChanged = changed("phone");
  const titleChanged = changed("jobTitle");
  const firstNameChanged = changed("firstName");
  const lastNameChanged = changed("lastName");

  // The role asked for: `role`, or a changed legacy `roles[]` (older API
  // clients). `roles[]` itself is derived from the role below.
  const nextRole = requestedRole(data, originalDoc);
  if ("roles" in data) delete (data as { roles?: unknown }).roles;
  const roleChanged = nextRole !== null;
  const syncStaff = roleChanged;
  if (roleChanged) {
    const roles = await loadRoles(createAdminClient());
    const refusal = roleChangeRefusal({
      actorRole: (req.user as { role?: string | null }).role,
      actorManagesPeople: userCan(req.user, CORE_PERMISSIONS.people, "all"),
      actorIsTarget: String(req.user.id) === String(originalDoc?.id),
      from: originalDoc?.role,
      to: nextRole,
      fromIsStaff: isStaffRole(roles, originalDoc?.role),
      toIsStaff: isStaffRole(roles, nextRole),
    });
    if (refusal) throw new APIError(refusal, 403);
  }

  if (
    !emailChanged &&
    !nameChanged &&
    !phoneChanged &&
    !titleChanged &&
    !firstNameChanged &&
    !lastNameChanged &&
    !syncStaff
  ) {
    return data;
  }

  const admin = createAdminClient();

  // 1. Auth user: login email + the user_metadata the app reads.
  const attrs: {
    email?: string;
    email_confirm?: boolean;
    user_metadata?: Record<string, unknown>;
  } = {};
  if (emailChanged) {
    const email = norm(data.email);
    if (!email) {
      throw new APIError("A linked user must keep an email address.", 400);
    }
    attrs.email = email;
    attrs.email_confirm = true;
  }
  const meta: Record<string, unknown> = {};
  if (nameChanged) meta.display_name = norm(data.displayName);
  if (phoneChanged) meta.phone = norm(data.phone);
  if (Object.keys(meta).length) attrs.user_metadata = meta;

  if (Object.keys(attrs).length) {
    const { error } = await admin.auth.admin.updateUserById(
      supabaseUserId,
      attrs,
    );
    if (error) {
      if (error.code === "email_exists") {
        throw new APIError(
          "That email address is already used by another account.",
          409,
        );
      }
      throw new APIError(
        `Could not update the Supabase account: ${error.message}`,
        502,
      );
    }
  }

  // 2. profiles row (RLS clients — web + native — read it).
  const profile: {
    display_name?: string;
    phone?: string | null;
    title?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    is_staff?: boolean;
  } = {};
  // display_name is NOT NULL-ish in practice (handle_new_user always sets it):
  // a cleared CMS display name keeps the profile's current one.
  const displayName = norm(data.displayName);
  if (nameChanged && displayName) profile.display_name = displayName;
  if (phoneChanged) profile.phone = norm(data.phone);
  if (titleChanged) profile.title = norm(data.jobTitle);
  if (firstNameChanged) profile.first_name = norm(data.firstName);
  if (lastNameChanged) profile.last_name = norm(data.lastName);
  if (Object.keys(profile).length) {
    const { data: saved, error } = await admin
      .from("profiles")
      .update(profile)
      .eq("id", supabaseUserId)
      .select("display_name, phone_verified_at")
      .maybeSingle();
    if (error) {
      throw new APIError(
        `Could not update the user's profile: ${error.message}`,
        502,
      );
    }
    // The database decides whether the new number is the one they proved.
    if (phoneChanged) data.phoneVerifiedAt = saved?.phone_verified_at ?? null;
    const followed = norm(saved?.display_name);
    if (
      (firstNameChanged || lastNameChanged) &&
      !nameChanged &&
      followed &&
      followed !== norm(originalDoc?.displayName)
    ) {
      data.displayName = followed;
      // The menus read user_metadata. Best-effort: the save already worked.
      const { error: metaError } = await admin.auth.admin.updateUserById(
        supabaseUserId,
        { user_metadata: { display_name: followed } },
      );
      if (metaError) {
        req.payload.logger.warn(
          `[sync-user-to-supabase] display name metadata for ${supabaseUserId}: ${metaError.message}`,
        );
      }
    }
  }

  // 3. Role (kit_user_roles; is_staff follows in the database).
  if (roleChanged) {
    const { error } = await admin.rpc("kit_set_user_role", {
      _user: supabaseUserId,
      _role: nextRole,
    });
    if (error) {
      throw new APIError(error.message, error.code === "42501" ? 403 : 400);
    }
    const roles = await loadRoles(admin);
    data.roles = legacyRolesForRole(nextRole, builtInBaseOf(roles, nextRole));
  }

  req.payload.logger.info(
    `[sync-user-to-supabase] updated ${supabaseUserId}: ${[
      emailChanged && "email",
      nameChanged && "displayName",
      phoneChanged && "phone",
      titleChanged && "jobTitle",
      firstNameChanged && "firstName",
      lastNameChanged && "lastName",
      syncStaff && `role=${String(nextRole)}`,
    ]
      .filter(Boolean)
      .join(", ")}`,
  );
  return data;
};
