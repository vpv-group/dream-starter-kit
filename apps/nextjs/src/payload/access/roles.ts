import type { BuiltInRole, LegacyRole } from "@acme/mod-kit/permissions";
import { BUILT_IN_ROLES, legacyRolesFor } from "@acme/mod-kit/permissions";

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
}): string | null {
  const { actorRole, actorManagesPeople, actorIsTarget, from, to } = opts;
  if (!actorManagesPeople) return "You can't change people's roles.";
  const privileged = (r: string | null | undefined) =>
    r === "owner" || r === "admin";
  if ((privileged(from) || privileged(to)) && actorRole !== "owner") {
    return "Only owners can grant or remove Owner and Admin.";
  }
  if (actorIsTarget && actorRole !== "owner") {
    return "You can't change your own role. Ask an owner.";
  }
  return null;
}
