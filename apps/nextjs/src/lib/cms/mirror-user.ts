import "server-only";

import { createAdminClient } from "~/lib/supabase/admin";
import { legacyRolesForRole } from "../../payload/access/roles";
import { withCmsSchemaHeal } from "./ensure-schema";
import { getPayloadClient } from "./payload-client";

/**
 * Mirror a Supabase user into the Payload `users` collection so the admin Users
 * page lists ALL app users (not just staff). Idempotent: creates the row once;
 * on later calls it only keeps the login email in step with Supabase Auth (plus
 * the explicit `syncProfile` fields and wallet backfill below).
 *
 * Providing `supabaseUserId` makes the staff-invite hook (payload/hooks/invite-
 * user.ts) skip — so mirroring a normal user does NOT send an invite or flag
 * `is_staff`. Admin login is still gated on `profiles.is_staff` by the SSO
 * strategy, so a mirrored non-staff row cannot sign in to /admin.
 *
 * Best-effort: any failure (CMS down, not migrated) is swallowed so it never
 * blocks the auth/redirect flow that calls it.
 */
export async function ensureCmsUser(user: {
  id: string;
  email?: string | null;
  name?: string | null;
  /**
   * Supabase `user_metadata`. The billing guest-account route + Stripe webhook
   * stamp the wallet identity here (phone, billing_postal_code, billing_address)
   * so this one-way Supabase -> Payload mirror can populate the cms.users
   * contact/billing fields (docs/ARCHITECTURE.md: profiles is the RLS source for
   * security-critical state incl. phone; cms.users mirrors + holds the address).
   */
  metadata?: Record<string, unknown> | null;
  /**
   * Member-edited profile fields to copy over an EXISTING row (the /profile
   * save path — POST /api/cms/mirror-self `{ syncProfile: true }`). Unlike the
   * wallet backfill above, these overwrite: the member just changed them. A
   * `null` clears the CMS value; an omitted key leaves it alone.
   */
  syncProfile?: {
    displayName?: string | null;
    phone?: string | null;
    phoneVerifiedAt?: string | null;
    jobTitle?: string | null;
    /** A `null` name is "not given yet" and never clears one staff typed. */
    firstName?: string | null;
    lastName?: string | null;
  };
}): Promise<boolean> {
  try {
    const payload = await getPayloadClient();

    // Map wallet-captured contact/billing from user_metadata onto the cms.users
    // shape (its `address` group has no `line1/line2/state`, so fold them in).
    const meta = user.metadata ?? {};
    const str = (v: unknown) =>
      typeof v === "string" && v.trim() ? v.trim() : undefined;
    const phone = str(meta.phone);
    const rawAddr = (meta.billing_address ?? null) as Record<
      string,
      unknown
    > | null;
    const postalCode =
      str(rawAddr?.postal_code) ?? str(meta.billing_postal_code);
    // Stripe addresses have line1 + line2; the cms.users address has a single
    // `street`, so fold both in rather than dropping line2.
    const street =
      [str(rawAddr?.line1), str(rawAddr?.line2)].filter(Boolean).join(", ") ||
      undefined;
    const address =
      rawAddr || postalCode
        ? {
            street,
            city: str(rawAddr?.city),
            region: str(rawAddr?.state),
            postalCode,
            country: str(rawAddr?.country),
          }
        : undefined;

    // `trash: true` includes soft-deleted rows: a member an admin moved to the
    // Trash must stay deleted (restore happens from the admin Trash view), not
    // be resurrected — and re-creating would trip the unique supabaseUserId
    // constraint and get masked by the catch below.
    // First cms.* query of the post-signup /welcome flow — self-heals a wiped
    // cms schema (lib/cms/ensure-schema.ts) so the founder's first login lands
    // on a working /cms-setup instead of a 500.
    const existing = await withCmsSchemaHeal(payload, () =>
      payload.find({
        collection: "users",
        where: { supabaseUserId: { equals: user.id } },
        limit: 1,
        depth: 0,
        trash: true,
      }),
    );
    if (existing.totalDocs === 0) {
      // A staff-flagged profile without a CMS row at mirror time is the
      // FOUNDER (the first signup, auto-flagged is_staff) — provision them as
      // the full CMS admin. Invited users already have a row (the invite hook
      // created it with the chosen roles), so this path never demotes/promotes
      // them. The CMS roles decide staff access from here on, so if the flag
      // can't be read we must NOT guess `member` (that would lock the founder
      // out of /admin): let the error reach the catch below and skip the
      // create — the next mirror call, or the SSO bridge's JIT-provisioning,
      // creates the row with the right roles.
      const adminClient = createAdminClient();
      const { data: profile, error: profileError } = await adminClient
        .from("profiles")
        .select("is_staff, first_name, last_name")
        .eq("id", user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      const isStaff = Boolean(profile?.is_staff);
      // Their role (Roles & Permissions): the database's, else what the
      // staff flag implies (the founder → owner is set by the database).
      const { data: roleRow } = await adminClient
        .from("kit_user_roles")
        .select("role_key")
        .eq("user_id", user.id)
        .maybeSingle();
      const role = roleRow?.role_key ?? (isStaff ? "admin" : "member");
      await payload.create({
        collection: "users",
        data: {
          supabaseUserId: user.id,
          email: user.email ?? `${user.id}@users.noreply.local`,
          name: user.name ?? undefined,
          ...(profile?.first_name ? { firstName: profile.first_name } : {}),
          ...(profile?.last_name ? { lastName: profile.last_name } : {}),
          role,
          roles: legacyRolesForRole(role),
          ...(phone ? { phone } : {}),
          ...(address ? { address } : {}),
        },
        overrideAccess: true,
        // Supabase is already the source of these values — don't write them
        // back (payload/hooks/sync-user-to-supabase.ts).
        context: { skipSupabaseSync: true },
      });
      return true;
    }

    // Row exists: backfill the wallet contact/billing onto EMPTY fields only —
    // never clobber a value a staff member or the user edited.
    const doc = existing.docs[0] as {
      id: string | number;
      email?: string | null;
      phone?: string | null;
      phoneVerifiedAt?: string | null;
      displayName?: string | null;
      jobTitle?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      address?: Record<string, string | null | undefined> | null;
      role?: string | null;
    };
    const data: Record<string, unknown> = {};
    // The role lives in the database (kit_user_roles — set by /admin, a
    // partner invite, the founder rule): keep the CMS copy in step.
    const { data: roleRow } = await createAdminClient()
      .from("kit_user_roles")
      .select("role_key")
      .eq("user_id", user.id)
      .maybeSingle();
    if (roleRow?.role_key && roleRow.role_key !== doc.role) {
      data.role = roleRow.role_key;
      data.roles = legacyRolesForRole(roleRow.role_key);
    }
    // Supabase Auth owns the login email: after a confirmed email change (or an
    // admin edit, which writes through to Auth first) bring the CMS copy in
    // line so /admin never shows a stale address.
    const authEmail = str(user.email);
    if (
      authEmail &&
      authEmail.toLowerCase() !== str(doc.email)?.toLowerCase()
    ) {
      data.email = authEmail;
    }
    // Only fields that actually differ: the `cms-user-sync` job runs this for
    // every profile change, and a no-op write would still bump the doc's
    // updatedAt — which refreshes an admin's open edit form mid-edit.
    const sync = user.syncProfile;
    if (sync) {
      const changed = (
        key: "displayName" | "phone" | "jobTitle" | "firstName" | "lastName",
        value: string | null | undefined,
      ) => {
        if (value === undefined) return;
        const next = str(value) ?? null;
        if (next !== (str(doc[key]) ?? null)) data[key] = next;
      };
      changed("displayName", sync.displayName);
      changed("phone", sync.phone);
      // Payload keeps milliseconds, Postgres microseconds: compare the moment.
      const moment = (v: string | null | undefined) =>
        v ? new Date(v).toISOString() : null;
      if (
        sync.phoneVerifiedAt !== undefined &&
        moment(sync.phoneVerifiedAt) !== moment(doc.phoneVerifiedAt)
      ) {
        data.phoneVerifiedAt = moment(sync.phoneVerifiedAt);
      }
      changed("jobTitle", sync.jobTitle);
      changed("firstName", sync.firstName ?? undefined);
      changed("lastName", sync.lastName ?? undefined);
    }
    if (
      phone &&
      !str(doc.phone) &&
      data.phone === undefined &&
      sync?.phone === undefined
    )
      data.phone = phone;
    if (address) {
      const cur = doc.address ?? {};
      const merged: Record<string, string> = {};
      for (const [k, v] of Object.entries(address)) {
        if (v && !str(cur[k])) merged[k] = v;
      }
      if (Object.keys(merged).length) data.address = { ...cur, ...merged };
    }
    if (Object.keys(data).length) {
      await payload.update({
        collection: "users",
        id: doc.id,
        data,
        overrideAccess: true,
        context: { skipSupabaseSync: true },
      });
    }
    return true;
  } catch (e) {
    // Non-fatal for request paths — the SSO bridge JIT-provisions staff, and
    // the `cms-user-sync` job (fed by the profiles queue) retries: it only
    // acknowledges the queue message when this returns true. Log (don't swallow silently) so a systemic mirror failure is
    // diagnosable in the server logs instead of presenting as a silently empty
    // Users page.
    console.warn(
      `[mirror-user] ensureCmsUser failed for ${user.id}`,
      e instanceof Error ? e.message : e,
    );
    return false;
  }
}

/**
 * Give a user their billing tags (a new account gets "Free"). Billing owns
 * them — it keeps plan/status/billing-cycle/store tags in step with purchases
 * from every payment provider — so this just asks billing's `onUserCreated`
 * service. Idempotent; a no-op when billing isn't installed.
 */
export async function ensureBillingTags(userId: string): Promise<void> {
  try {
    const { billingServices, billingServiceContext } =
      await import("~/lib/mod/billing");
    const billing = await billingServices();
    await billing?.onUserCreated(billingServiceContext, { userId });
  } catch (e) {
    // Non-fatal — log so a systemic failure is visible in the server logs.
    console.warn(
      `[mirror-user] billing tags failed for ${userId}`,
      e instanceof Error ? e.message : e,
    );
  }
}
