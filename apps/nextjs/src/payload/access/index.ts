import type {
  Access,
  AccessResult,
  FieldAccess,
  PayloadRequest,
} from "payload";

import type { PermissionSubject } from "@acme/mod-kit/permissions";
import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

/**
 * Access helpers, driven by Roles & Permissions (docs/ROLES.md).
 *
 * Each helper reads the signed-in person's permission map — attached to
 * `req.user` by the SSO strategy (auth/supabase-strategy.ts), so editing a
 * role in /admin → Settings → Roles & Permissions changes what it allows —
 * and falls back to the built-in defaults of the legacy `roles[]` for users
 * loaded without one (Local API callers). The names stay the same so
 * collections don't change:
 *
 *   isAdmin / adminFieldAccess   admin.settings (all)
 *   people helpers               admin.people (all)
 *   isStaff / *OrStaff           admin.content (all) — content staff
 *   isWriter / staffOrOwnAuthor  admin.content (own) — authors
 *   canAccessAdmin               admin.access
 *
 * Note: the SSO bridge (payload/auth/supabase-strategy.ts) authenticates
 * ONLY staff app users (`profiles.is_staff`, which follows the role's kind),
 * so the member-scoped constraints below (`ownsOrStaff`, `isAdminOrSelf`)
 * are exercised via the Local API today.
 */

/**
 * Legacy CMS roles that carry staff access (the `roles[]` select). Since
 * Roles & Permissions, a person's role (kit_user_roles) is the truth and
 * `roles[]` is kept in step with it for older code.
 */
export const ADMIN_PANEL_ROLES = ["admin", "editor", "author"] as const;

/** True iff `roles` includes admin, editor or author (legacy `is_staff`). */
export const hasStaffRole = (roles?: readonly string[] | null): boolean =>
  Boolean(
    roles?.some((r) => (ADMIN_PANEL_ROLES as readonly string[]).includes(r)),
  );

type ReqUser = PayloadRequest["user"];

const subject = (user: ReqUser): PermissionSubject | null =>
  (user as PermissionSubject | null | undefined) ?? null;

/** Whether the user holds a permission (see @acme/mod-kit/permissions). */
export const userCan = (
  user: ReqUser,
  key: string,
  level: "own" | "all" = "own",
): boolean => can(subject(user), key, level);

const contentStaff = (user: ReqUser) =>
  userCan(user, CORE_PERMISSIONS.content, "all");
const managesPeople = (user: ReqUser) =>
  userCan(user, CORE_PERMISSIONS.people, "all");

/** Access from a permission key (module or core). */
export const hasPermission =
  (key: string, level: "own" | "all" = "own"): Access =>
  ({ req: { user } }) =>
    userCan(user, key, level);

/** Anyone, authenticated or not — used for public assets (e.g. media). */
export const anyone: Access = () => true;

/** Full administrators: Settings (Owner and Admin by default). */
export const isAdmin: Access = ({ req: { user } }) =>
  userCan(user, CORE_PERMISSIONS.settings, "all");

/** People managers (Users, invites, roles of people). */
export const isPeopleManager: Access = ({ req: { user } }) =>
  managesPeople(user);

/** Content staff: every content item (Editor and up by default). */
export const isStaff: Access = ({ req: { user } }) => contentStaff(user);

/**
 * Admin-panel gate (`access.admin` on `users`): admin, editor or author may
 * open /admin. Layered on top of the SSO strategy's `profiles.is_staff` gate —
 * both must pass (they agree by construction: `is_staff` follows the roles).
 */
export const canAccessAdmin = ({
  req: { user },
}: {
  req: PayloadRequest;
}): boolean => userCan(user, CORE_PERMISSIONS.adminAccess, "all");

/** People managers see everyone; everyone else only their own `users` row. */
export const isAdminOrSelf: Access = ({ req: { user } }) => {
  if (managesPeople(user)) return true;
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
    if (contentStaff(user)) return true;
    if (user) return { [ownerField]: { equals: user.id } };
    return false;
  };

/**
 * Public read of PUBLISHED docs only; staff see everything (incl. drafts).
 * Returns a query constraint that Payload ANDs into the find. Requires the
 * collection to have `versions: { drafts: true }` (adds `_status`).
 */
export const publishedOrStaff: Access = ({ req: { user } }) => {
  if (contentStaff(user)) return true;
  return { _status: { equals: "published" } };
};

/**
 * Moderated user content (comments, reviews): public reads see `approved`
 * rows only; staff see everything.
 */
export const approvedOrStaff: Access = ({ req: { user } }) => {
  if (contentStaff(user)) return true;
  return { status: { equals: "approved" } };
};

/**
 * Approved rows for everyone; a signed-in member also sees their own rows in
 * any status (e.g. a comment still Pending approval); staff see all.
 */
export const approvedOwnOrStaff =
  (ownerField: string): Access =>
  ({ req: { user } }): AccessResult => {
    if (contentStaff(user)) return true;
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
  if (!managesPeople(user)) return false;
  if (!user) return false;
  if (id !== undefined) return String(id) !== String(user.id);
  return { id: { not_equals: user.id } };
};

/** Staff, plus authors (who write their own items, PLAN §25). */
export const isWriter: Access = ({ req: { user } }) =>
  userCan(user, CORE_PERMISSIONS.content, "own");

/**
 * Staff edit every item; an author only the items they wrote (`field`
 * points at them). Everyone else, nothing.
 */
export const staffOrOwnAuthor =
  (field = "author"): Access =>
  ({ req: { user } }): AccessResult => {
    if (contentStaff(user)) return true;
    if (user && userCan(user, CORE_PERMISSIONS.content, "own")) {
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
    if (contentStaff(user)) return true;
    if (user && userCan(user, CORE_PERMISSIONS.content, "own")) {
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
  contentStaff(user);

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
  if (contentStaff(req.user)) return true;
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

/** Field-level lock: only admins may update. */
export const adminFieldAccess: FieldAccess = ({ req: { user } }) =>
  userCan(user, CORE_PERMISSIONS.settings, "all");

/** Field-level lock: people managers (e.g. a user's role). */
export const peopleFieldAccess: FieldAccess = ({ req: { user } }) =>
  managesPeople(user);
