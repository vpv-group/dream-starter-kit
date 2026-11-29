import type {
  Access,
  AccessResult,
  FieldAccess,
  PayloadRequest,
} from "payload";

/**
 * Role-based access helpers for the `roles: string[]` model on `users`
 * (admin | editor | author | member).
 *
 * Note: the SSO bridge (payload/auth/supabase-strategy.ts) currently
 * authenticates ONLY staff app users (`profiles.is_staff`), so the
 * member-scoped query constraints below (`ownsOrStaff`, `isAdminOrSelf`)
 * are exercised via the Local API today and become live for members when
 * the member API bridge ships (documented follow-up).
 */

const STAFF_ROLES = ["admin", "editor"];

/**
 * Roles that may enter /admin. These are also the roles that carry staff
 * access: `profiles.is_staff` is derived from them (true iff the user holds
 * at least one), written through on every admin save of a user
 * (hooks/sync-user-to-supabase.ts) and at invite time (hooks/invite-user.ts).
 */
export const ADMIN_PANEL_ROLES = ["admin", "editor", "author"] as const;

/** True iff `roles` includes admin, editor or author — i.e. `is_staff`. */
export const hasStaffRole = (roles?: readonly string[] | null): boolean =>
  Boolean(
    roles?.some((r) => (ADMIN_PANEL_ROLES as readonly string[]).includes(r)),
  );

type ReqUser = PayloadRequest["user"];

const hasRole = (user: ReqUser, roles: string[]): boolean =>
  Boolean(user?.roles.some((r: string) => roles.includes(r)));

/** Anyone, authenticated or not — used for public assets (e.g. media). */
export const anyone: Access = () => true;

/** Full administrators only. */
export const isAdmin: Access = ({ req: { user } }) =>
  Boolean(user?.roles.includes("admin"));

/** Content staff: admin or editor. */
export const isStaff: Access = ({ req: { user } }) =>
  hasRole(user, STAFF_ROLES);

/**
 * Admin-panel gate (`access.admin` on `users`): admin, editor or author may
 * open /admin. Layered on top of the SSO strategy's `profiles.is_staff` gate —
 * both must pass (they agree by construction: `is_staff` follows the roles).
 */
export const canAccessAdmin = ({
  req: { user },
}: {
  req: PayloadRequest;
}): boolean => hasStaffRole(user?.roles);

/** Admins see everyone; everyone else only their own `users` row. */
export const isAdminOrSelf: Access = ({ req: { user } }) => {
  if (user?.roles.includes("admin")) return true;
  if (user) return { id: { equals: user.id } };
  return false;
};

/**
 * Owner-scoped rows (enrollments, reviews, …): staff see
 * everything; an authenticated user only rows whose `ownerField` is them.
 */
export const ownsOrStaff =
  (ownerField = "user"): Access =>
  ({ req: { user } }) => {
    if (hasRole(user, STAFF_ROLES)) return true;
    if (user) return { [ownerField]: { equals: user.id } };
    return false;
  };

/**
 * Public read of PUBLISHED docs only; staff see everything (incl. drafts).
 * Returns a query constraint that Payload ANDs into the find. Requires the
 * collection to have `versions: { drafts: true }` (adds `_status`).
 */
export const publishedOrStaff: Access = ({ req: { user } }) => {
  if (hasRole(user, STAFF_ROLES)) return true;
  return { _status: { equals: "published" } };
};

/**
 * Moderated user content (comments, reviews): public reads see `approved`
 * rows only; staff see everything.
 */
export const approvedOrStaff: Access = ({ req: { user } }) => {
  if (hasRole(user, STAFF_ROLES)) return true;
  return { status: { equals: "approved" } };
};

/**
 * Approved rows for everyone; a signed-in member also sees their own rows in
 * any status (e.g. a comment still Pending approval); staff see all.
 */
export const approvedOwnOrStaff =
  (ownerField: string): Access =>
  ({ req: { user } }): AccessResult => {
    if (hasRole(user, STAFF_ROLES)) return true;
    if (!user) return { status: { equals: "approved" } };
    return {
      or: [
        { status: { equals: "approved" } },
        { [ownerField]: { equals: user.id } },
      ],
    };
  };

/**
 * Users: admins may trash or delete any account but their own (an admin
 * removing themselves would lock the site out of /admin). Payload checks
 * `delete` for trashing too. A bulk action gets a filter that leaves the
 * signed-in admin out.
 */
export const adminsDeleteOthers: Access = ({ req: { user }, id }) => {
  if (!hasRole(user, ["admin"])) return false;
  if (!user) return false;
  if (id !== undefined) return String(id) !== String(user.id);
  return { id: { not_equals: user.id } };
};

/** Admins, editors and authors: everyone who writes content. */
const WRITER_ROLES = ["admin", "editor", "author"];

/** Staff, plus authors (who write their own items, PLAN §25). */
export const isWriter: Access = ({ req: { user } }) =>
  hasRole(user, WRITER_ROLES);

/**
 * Staff edit every item; an author only the items they wrote (`field`
 * points at them). Everyone else, nothing.
 */
export const staffOrOwnAuthor =
  (field = "author"): Access =>
  ({ req: { user } }): AccessResult => {
    if (hasRole(user, STAFF_ROLES)) return true;
    if (user && hasRole(user, ["author"])) {
      return { [field]: { equals: user.id } };
    }
    return false;
  };

/**
 * Published items for everyone; an author also sees their own drafts;
 * staff see all.
 */
export const publishedOwnOrStaff =
  (field = "author"): Access =>
  ({ req: { user } }): AccessResult => {
    if (hasRole(user, STAFF_ROLES)) return true;
    if (user && hasRole(user, ["author"])) {
      return {
        or: [
          { _status: { equals: "published" } },
          { [field]: { equals: user.id } },
        ],
      };
    }
    return { _status: { equals: "published" } };
  };

/** Field-level lock: only staff may read/update the field. */
export const staffFieldAccess: FieldAccess = ({ req: { user } }) =>
  hasRole(user, STAFF_ROLES);

/**
 * Field-level premium gate (CMS-configurable, Stripe-unlocked). A field carrying
 * this `read` access is returned only when the document's `accessLevel` allows
 * the viewer:
 *   - `public`  → always
 *   - `members` → any signed-in viewer
 *   - `premium` → an active/trialing subscription
 * Staff always read it (so /admin previews the real content).
 *
 * Entitlement is resolved server-side (Supabase session + RLS subscription read)
 * and injected via the Local-API `context: { isPremium, isLoggedIn }`. Because
 * Payload strips a field whose `read` returns false, premium content never
 * leaves the server for a non-entitled viewer — the paywall is enforced by
 * access control, not just hidden client-side. Requires an `accessLevel` select
 * field on the collection (see fields/access-level.ts).
 */
export const premiumFieldAccess: FieldAccess = ({ req, doc, siblingData }) => {
  if (hasRole(req.user, STAFF_ROLES)) return true;
  const level =
    (doc as { accessLevel?: string } | null | undefined)?.accessLevel ??
    (siblingData as { accessLevel?: string } | null | undefined)?.accessLevel;
  // No document context. Payload runs field access with no `doc` during its
  // permission/query-validation phase (`getEntityPermissions`, fetchData:false).
  // We can't prove the field is public here, so fail CLOSED for non-staff —
  // otherwise an anonymous REST caller could pass `where[body][like]=…` and use
  // whether a premium post is returned as a boolean oracle to reconstruct the
  // withheld content. (Per-document reads always pass a real `doc`, so genuine
  // public content is still returned.)
  if (level === undefined) return false;
  const ctx = req.context as
    { isPremium?: boolean; isLoggedIn?: boolean } | undefined;
  if (level === "premium") return Boolean(ctx?.isPremium);
  if (level === "members") return Boolean(ctx?.isLoggedIn ?? ctx?.isPremium);
  return true;
};

/** Field-level lock: only admins may update (e.g. `users.roles`). */
export const adminFieldAccess: FieldAccess = ({ req: { user } }) =>
  Boolean(user?.roles.includes("admin"));
