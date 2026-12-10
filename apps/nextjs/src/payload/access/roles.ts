import type { BuiltInRole, LegacyRole } from "@acme/mod-kit/permissions";
import {
  BUILT_IN_ROLES,
  legacyRolesFor,
  roleFromLegacyRoles,
} from "@acme/mod-kit/permissions";

/**
 * The legacy `roles[]` (cms.users) for a role key. Built-in roles map
 * directly; a custom role maps through the built-in it is based on, which
 * callers resolve with `builtInBaseOf` when they can reach the database.
 */
export function legacyRolesForRole(
  role: string,
  base?: BuiltInRole | null,
): LegacyRole[] {
  if ((BUILT_IN_ROLES as readonly string[]).includes(role)) {
    return legacyRolesFor(role as BuiltInRole);
  }
  return legacyRolesFor(base ?? "member");
}

interface RoleRow {
  key: string;
  kind: string;
  based_on: string | null;
}

/** Minimal client shape (service-role or session supabase-js client). */
export interface RolesReader {
  from(table: "kit_roles"): {
    select(columns: "key, kind, based_on"): PromiseLike<{
      data: RoleRow[] | null;
      error: { message: string } | null;
    }>;
  };
}

/** Every role, keyed. */
export async function loadRoles(
  client: RolesReader,
): Promise<Map<string, RoleRow>> {
  const { data, error } = await client
    .from("kit_roles")
    .select("key, kind, based_on");
  if (error) throw new Error(`Could not read roles: ${error.message}`);
  return new Map((data ?? []).map((r) => [r.key, r]));
}

/** Whether a role gives staff access (an unknown role counts: fail closed). */
export function isStaffRole(
  roles: Map<string, RoleRow>,
  role: string | null | undefined,
): boolean {
  if (!role) return false;
  const row = roles.get(role);
  return row ? row.kind === "staff" : true;
}

/** The built-in role a role is (or is based on). */
export function builtInBaseOf(
  roles: Map<string, RoleRow>,
  role: string,
): BuiltInRole | null {
  let cur = roles.get(role);
  for (let hops = 0; cur && hops < 10; hops++) {
    if ((BUILT_IN_ROLES as readonly string[]).includes(cur.key)) {
      return cur.key as BuiltInRole;
    }
    cur = cur.based_on ? roles.get(cur.based_on) : undefined;
  }
  return null;
}

/**
 * Whether `actor` (their role key + whether they manage people) may move
 * `target` from `from` to `to`. Mirrors public.kit_set_user_role so the CMS
 * can explain a refusal before calling it.
 */
export function roleChangeRefusal(opts: {
  actorRole: string | null | undefined;
  actorManagesPeople: boolean;
  actorIsTarget: boolean;
  from: string | null | undefined;
  to: string;
  /** Whether the current / the new role is a staff role (kit_roles.kind). */
  fromIsStaff: boolean;
  toIsStaff: boolean;
}): string | null {
  const { actorRole, actorManagesPeople, actorIsTarget, from, to } = opts;
  if (!actorManagesPeople) return "You can't change people's roles.";
  const privileged = (r: string | null | undefined) =>
    r === "owner" || r === "admin";
  if ((privileged(from) || privileged(to)) && actorRole !== "owner") {
    return "Only owners can grant or remove Owner and Admin.";
  }
  if ((opts.fromIsStaff || opts.toIsStaff) && !privileged(actorRole)) {
    return "Only owners and admins can grant or remove staff roles.";
  }
  if (actorIsTarget && actorRole !== "owner") {
    return "You can't change your own role. Ask an owner.";
  }
  return null;
}

/**
 * The role a create or update asks for. `role` wins; callers that still send
 * the legacy `roles[]` (older API and MCP clients, scripts) are mapped to the
 * matching built-in role — on an update only when `roles[]` actually differs
 * from what the current role implies (the /admin form re-sends it as is).
 * Null = no role change asked.
 */
export function requestedRole(
  data: { role?: unknown; roles?: unknown },
  original?: { role?: string | null; roles?: readonly string[] | null } | null,
): string | null {
  const explicit =
    typeof data.role === "string" && data.role.trim() ? data.role.trim() : null;
  const current = original?.role ?? null;
  if (
    explicit &&
    explicit !== current &&
    !(explicit === "member" && !original)
  ) {
    return explicit;
  }
  if (!Array.isArray(data.roles)) return original ? null : explicit;
  const legacy = (data.roles as unknown[]).filter(
    (r): r is string => typeof r === "string",
  );
  const mapped = roleFromLegacyRoles(legacy);
  if (!original) return mapped === "member" ? (explicit ?? "member") : mapped;
  const now = [...(original.roles ?? [])].sort().join(",");
  if ([...legacy].sort().join(",") === now) return null;
  return mapped === current ? null : mapped;
}
