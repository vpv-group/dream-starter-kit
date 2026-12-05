import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";

export type MentionableKind = "staff" | "partner" | "member";

export interface MentionablePerson {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  email: string | null;
  /** Audience kind for this workspace: staff, partner company member, or member. */
  kind: MentionableKind;
}

/**
 * Workspace-scoped people for @mentions and share search.
 *
 * Company / client-portal notes workspaces (`kind = company`):
 *   - org memberships (members, or partners when the org is a partner company)
 *   - all staff (client-portal collaborators)
 *
 * Personal / site workspaces: note author + existing note grants only.
 */
export async function listNoteMentionables(
  db: SupabaseClient<Database>,
  note: { id: string; created_by: string; workspace_id: string },
): Promise<MentionablePerson[]> {
  const { data: ws, error: wsErr } = await db
    .from("mod_notes_workspaces")
    .select("kind, org_id")
    .eq("id", note.workspace_id)
    .maybeSingle();
  if (wsErr) throw new Error(`notes mentionables workspace: ${wsErr.message}`);

  const ids = new Set<string>();
  const kindById = new Map<string, MentionableKind>();

  const mark = (id: string, kind: MentionableKind) => {
    ids.add(id);
    const prev = kindById.get(id);
    // Prefer staff > partner > member when someone matches more than one.
    if (!prev || rank(kind) < rank(prev)) kindById.set(id, kind);
  };

  if (ws?.kind === "company" && ws.org_id) {
    const { data: org, error: orgErr } = await db
      .from("organizations")
      .select("id, kind")
      .eq("id", ws.org_id)
      .maybeSingle();
    if (orgErr) throw new Error(`notes mentionables org: ${orgErr.message}`);

    const memberKind: MentionableKind =
      org?.kind === "partner" ? "partner" : "member";

    const { data: members, error: memErr } = await db
      .from("memberships")
      .select("user_id")
      .eq("org_id", ws.org_id);
    if (memErr) {
      throw new Error(`notes mentionables members: ${memErr.message}`);
    }
    for (const m of members) mark(m.user_id, memberKind);

    const { data: staffRows, error: staffErr } = await db
      .from("profiles")
      .select("id")
      .eq("is_staff", true)
      .eq("is_anonymous", false);
    if (staffErr) {
      throw new Error(`notes mentionables staff: ${staffErr.message}`);
    }
    for (const s of staffRows) mark(s.id, "staff");
  } else {
    mark(note.created_by, "member");
    const { data: grants, error: grantErr } = await db
      .from("mod_notes_grants")
      .select("user_id")
      .eq("note_id", note.id);
    if (grantErr) {
      throw new Error(`notes mentionables grants: ${grantErr.message}`);
    }
    for (const g of grants) mark(g.user_id, "member");
  }

  const idList = [...ids];
  if (idList.length === 0) return [];

  const { data: profiles, error: pErr } = await db
    .from("profiles")
    .select("id, display_name, avatar_url, email, is_staff")
    .in("id", idList);
  if (pErr) throw new Error(`notes mentionables profiles: ${pErr.message}`);

  // Partner kit role upgrades someone invited onto a client org.
  const { data: partnerRoleKeys, error: keysErr } = await db
    .from("kit_roles")
    .select("key")
    .eq("kind", "partner");
  if (keysErr) {
    throw new Error(`notes mentionables partner roles: ${keysErr.message}`);
  }
  const partnerKeys = (partnerRoleKeys ?? []).map((r) => r.key);
  if (partnerKeys.length > 0) {
    const { data: partnerUsers, error: roleErr } = await db
      .from("kit_user_roles")
      .select("user_id")
      .in("user_id", idList)
      .in("role_key", partnerKeys);
    if (roleErr) {
      throw new Error(`notes mentionables roles: ${roleErr.message}`);
    }
    for (const row of partnerUsers ?? []) mark(row.user_id, "partner");
  }

  return [...(profiles ?? [])]
    .map((p) => ({
      id: p.id,
      display_name: p.display_name,
      avatar_url: p.avatar_url,
      email: p.email,
      kind: p.is_staff
        ? ("staff" as const)
        : (kindById.get(p.id) ?? ("member" as const)),
    }))
    .sort((a, b) => {
      const kr = rank(a.kind) - rank(b.kind);
      if (kr !== 0) return kr;
      const an = (a.display_name ?? a.email ?? "").toLowerCase();
      const bn = (b.display_name ?? b.email ?? "").toLowerCase();
      return an.localeCompare(bn);
    });
}

function rank(kind: MentionableKind): number {
  if (kind === "staff") return 0;
  if (kind === "partner") return 1;
  return 2;
}
