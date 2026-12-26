import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";

/**
 * Users → ⋯ → **View as User** (PLAN §11.27, read-only v1): what one member
 * sees in the app, gathered on the server for an admin. Nothing here signs
 * in as the member or changes anything: it reads with the service-role
 * client (server-only, golden rule #2) and the caller checks the admin.
 *
 * Each view is written to the audit log, since it shows a member's data.
 */
type Admin = SupabaseClient<Database>;

export interface MemberView {
  profile: {
    displayName: string | null;
    email: string | null;
    phone: string | null;
    phoneVerified: boolean;
    title: string | null;
    avatarUrl: string | null;
    isStaff: boolean;
    isAnonymous: boolean;
  } | null;
  signedUpAt: string | null;
  lastSignInAt: string | null;
  tags: { name: string; color: string | null }[];
  workspaces: { name: string; role: string }[];
  favorites: {
    total: number;
    byCollection: { collection: string; count: number }[];
  };
}

/** Favorites per collection, most first (ties by name). */
export function countFavorites(rows: { collection: string }[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.collection, (counts.get(row.collection) ?? 0) + 1);
  }
  return {
    total: rows.length,
    byCollection: [...counts.entries()]
      .map(([collection, count]) => ({ collection, count }))
      .sort(
        (a, b) => b.count - a.count || a.collection.localeCompare(b.collection),
      ),
  };
}

export async function loadMemberView(
  admin: Admin,
  userId: string,
): Promise<MemberView> {
  const [profile, auth, tags, memberships, favorites] = await Promise.all([
    admin
      .from("profiles")
      .select(
        "display_name, email, phone, phone_verified_at, title, avatar_url, is_staff, is_anonymous",
      )
      .eq("id", userId)
      .maybeSingle(),
    admin.auth.admin.getUserById(userId),
    admin.from("user_tags").select("tags(name, color)").eq("user_id", userId),
    admin
      .from("memberships")
      .select("role, organizations(name)")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    admin
      .from("content_favorites")
      .select("collection")
      .eq("user_id", userId)
      .limit(1000),
  ]);

  const p = profile.data;
  return {
    profile: p
      ? {
          displayName: p.display_name,
          email: p.email,
          phone: p.phone,
          phoneVerified: p.phone_verified_at !== null,
          title: p.title,
          avatarUrl: p.avatar_url,
          isStaff: p.is_staff,
          isAnonymous: p.is_anonymous,
        }
      : null,
    signedUpAt: auth.data.user?.created_at ?? null,
    lastSignInAt: auth.data.user?.last_sign_in_at ?? null,
    tags: (tags.data ?? [])
      .map((row) => row.tags)
      .filter((tag): tag is { name: string; color: string | null } =>
        Boolean(tag),
      )
      .sort((a, b) => a.name.localeCompare(b.name)),
    workspaces: (memberships.data ?? []).map((row) => ({
      name: row.organizations.name,
      role: row.role,
    })),
    favorites: countFavorites(favorites.data ?? []),
  };
}

/** One audit row per view (who looked at whom). */
export async function auditMemberView(
  admin: Admin,
  actorId: string,
  userId: string,
): Promise<void> {
  const { error } = await admin.rpc("audit_log_event", {
    _action: "admin.view_as_user",
    _actor_id: actorId,
    _actor_type: "user",
    _entity_type: "user",
    _entity_id: userId,
    _meta: { readOnly: true },
  });
  if (error) console.warn("[view-as] audit failed", error.message);
}
