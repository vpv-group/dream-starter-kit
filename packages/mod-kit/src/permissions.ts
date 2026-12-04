/**
 * Roles & Permissions (docs/ROLES.md) — the shared, client-safe vocabulary.
 *
 * The database is the source of truth (`public.kit_roles`,
 * `kit_role_permissions`, `kit_user_roles`, `has_permission()`); this module
 * is how TypeScript reads what it says:
 *
 * - `Viewer`: who is signed in, their role, its kind, and their permission
 *   map (loaded once per request: the Payload SSO strategy attaches it to
 *   `req.user`, the app shell and host services load it for pages).
 * - `can(viewer, key, level)`: the same answer as SQL `has_permission`.
 *
 * Payload users loaded without a permission map (Local API callers, older
 * code paths) fall back to the built-in defaults of their legacy `roles[]`,
 * which match the defaults the migration seeds.
 */

export type PermissionLevel = "none" | "own" | "all";
export type RoleKind = "staff" | "partner" | "member";
export type PermissionMap = Readonly<Record<string, PermissionLevel>>;

export const BUILT_IN_ROLES = [
  "owner",
  "admin",
  "editor",
  "author",
  "partner",
  "member",
] as const;
export type BuiltInRole = (typeof BUILT_IN_ROLES)[number];

/** The core keys (modules add theirs with kit_register_permissions). */
export const CORE_PERMISSIONS = {
  adminAccess: "admin.access",
  content: "admin.content",
  community: "admin.community",
  marketing: "admin.marketing",
  channels: "admin.channels",
  navigation: "admin.navigation",
  business: "admin.business",
  modules: "admin.modules",
  people: "admin.people",
  commerce: "admin.commerce",
  settings: "admin.settings",
  rolesManage: "roles.manage",
  partnersManage: "partners.manage",
  mcpUse: "mcp.use",
} as const;

const RANK: Record<PermissionLevel, number> = { none: 0, own: 1, all: 2 };

/** Whether `have` satisfies `need` (none < own < all). */
export function levelAllows(
  have: PermissionLevel | null | undefined,
  need: Exclude<PermissionLevel, "none"> = "own",
): boolean {
  return RANK[have ?? "none"] >= RANK[need];
}

const ALL_STAFF: Record<string, PermissionLevel> = {
  "admin.access": "all",
  "admin.content": "all",
  "admin.community": "all",
  "admin.marketing": "all",
  "admin.channels": "all",
  "admin.navigation": "all",
  "admin.business": "all",
  "admin.modules": "all",
  "admin.people": "all",
  "admin.commerce": "all",
  "admin.settings": "all",
  "roles.manage": "all",
  "partners.manage": "all",
  "mcp.use": "all",
};

/**
 * Built-in defaults (mirror the migration's core keys). Used only when a
 * user object carries no loaded map; module keys then resolve to `none`
 * except for owners/admins, who hold everything by default.
 */
export const BUILT_IN_DEFAULTS: Record<BuiltInRole, PermissionMap> = {
  owner: ALL_STAFF,
  admin: ALL_STAFF,
  editor: {
    "admin.access": "all",
    "admin.content": "all",
    "admin.community": "all",
    "admin.marketing": "all",
    "admin.channels": "all",
    "admin.business": "all",
    "admin.modules": "all",
    "partners.manage": "all",
    "mcp.use": "all",
  },
  author: {
    "admin.access": "all",
    "admin.content": "own",
    "mcp.use": "all",
  },
  partner: { "mcp.use": "all" },
  member: {},
};

/** The role the legacy `roles[]` array amounts to. */
export function roleFromLegacyRoles(
  roles: readonly string[] | null | undefined,
): BuiltInRole {
  const list = roles ?? [];
  for (const r of ["owner", "admin", "editor", "author", "partner"] as const) {
    if (list.includes(r)) return r;
  }
  return "member";
}

/** The legacy CMS `roles[]` values. */
export type LegacyRole = "admin" | "editor" | "author" | "member";

/** The legacy `roles[]` for a built-in role (kept in step on cms.users). */
export function legacyRolesFor(builtIn: BuiltInRole): LegacyRole[] {
  switch (builtIn) {
    case "owner":
    case "admin":
      return ["admin"];
    case "editor":
      return ["editor"];
    case "author":
      return ["author"];
    default:
      return ["member"];
  }
}

/** Anything carrying a role and/or a loaded permission map. */
export interface PermissionSubject {
  roles?: readonly string[] | null;
  /** The role key (kit_user_roles), when known. */
  role?: string | null;
  /** Loaded by the SSO strategy / viewer loaders. */
  _permissions?: PermissionMap | null;
  _roleKind?: RoleKind | null;
}

/** A subject's permission map: loaded, else the legacy defaults. */
export function permissionsOf(
  subject: PermissionSubject | null | undefined,
): PermissionMap {
  if (!subject) return {};
  if (subject._permissions) return subject._permissions;
  const role =
    subject.role && (BUILT_IN_ROLES as readonly string[]).includes(subject.role)
      ? (subject.role as BuiltInRole)
      : roleFromLegacyRoles(subject.roles);
  return BUILT_IN_DEFAULTS[role];
}

/** Whether the subject holds `key` at `level` or above. */
export function can(
  subject: PermissionSubject | null | undefined,
  key: string,
  level: Exclude<PermissionLevel, "none"> = "own",
): boolean {
  if (!subject) return false;
  const map = permissionsOf(subject);
  const have = map[key];
  if (have !== undefined) return levelAllows(have, level);
  // Unknown to a fallback map (a module key): owners and admins hold it.
  if (!subject._permissions) {
    const role = subject.role ?? roleFromLegacyRoles(subject.roles);
    return role === "owner" || role === "admin";
  }
  return false;
}

/** The signed-in person as pages and routes see them. */
export interface Viewer {
  userId: string;
  role: string;
  kind: RoleKind;
  permissions: PermissionMap;
  /** Partner users: their partner company (organizations.kind = 'partner'). */
  partnerOrgId: string | null;
  /** Staff previewing a partner company (docs/ROLES.md → Preview as Partner). */
  partnerPreviewOrgId: string | null;
}

/** `can` for a Viewer. */
export function viewerCan(
  viewer: Pick<Viewer, "permissions"> | null | undefined,
  key: string,
  level: Exclude<PermissionLevel, "none"> = "own",
): boolean {
  return levelAllows(viewer?.permissions[key], level);
}

/** Rows of `my_permissions()` → a map. */
export function toPermissionMap(
  rows: readonly { key: string; level: string }[] | null | undefined,
): PermissionMap {
  const out: Record<string, PermissionLevel> = {};
  for (const r of rows ?? []) {
    out[r.key] =
      r.level === "all" || r.level === "own" ? r.level : ("none" as const);
  }
  return out;
}

/** The few RPCs `loadViewer` calls (any supabase-js client fits). */
interface ViewerRpcClient {
  auth: {
    getUser(): PromiseLike<{
      data: { user: { id: string; is_anonymous?: boolean } | null };
    }>;
  };
  rpc(fn: string): PromiseLike<{ data: unknown; error: unknown }>;
}

/**
 * The signed-in person as the database sees them, through their own RLS
 * session: role, kind, permission map, partner company, and the partner
 * company staff are previewing. Null when signed out or anonymous. Fails
 * closed (a member with no permissions) when the roles schema isn't there
 * (kit < 2.16).
 */
export async function loadViewer(
  supabase: ViewerRpcClient,
): Promise<Viewer | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return null;
  const call = async <T>(fn: string): Promise<T | null> => {
    try {
      const { data, error } = await supabase.rpc(fn);
      return error ? null : (data as T);
    } catch {
      return null;
    }
  };
  const [role, kind, perms, partnerOrgId, previewOrgId] = await Promise.all([
    call<string>("caller_role"),
    call<string>("caller_role_kind"),
    call<{ key: string; level: string }[]>("my_permissions"),
    call<string>("caller_partner_org_id"),
    call<string>("staff_partner_preview_org"),
  ]);
  const roleKind: RoleKind =
    kind === "staff" || kind === "partner" ? kind : "member";
  return {
    userId: user.id,
    role: role ?? "member",
    kind: roleKind,
    permissions: toPermissionMap(perms),
    partnerOrgId: roleKind === "partner" ? (partnerOrgId ?? null) : null,
    partnerPreviewOrgId: roleKind === "staff" ? (previewOrgId ?? null) : null,
  };
}

/**
 * Whom a page should treat the viewer as: a partner (a Partner user, or
 * staff previewing a partner company), staff, or a member.
 */
export function effectiveKind(viewer: Viewer | null | undefined): RoleKind {
  if (!viewer) return "member";
  if (viewer.kind === "staff" && viewer.partnerPreviewOrgId) return "partner";
  return viewer.kind;
}
