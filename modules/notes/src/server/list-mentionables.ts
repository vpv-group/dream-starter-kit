import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";

export interface MentionablePerson {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  email: string | null;
}

/**
 * People who can be @mentioned on a note: author, invitees, and (for company
 * workspaces) org members. Uses a service client so profile rows are readable.
 */
export async function listNoteMentionables(
  db: SupabaseClient<Database>,
  note: { id: string; created_by: string; workspace_id: string },
): Promise<MentionablePerson[]> {
  const ids = new Set<string>([note.created_by]);

  const { data: grants, error: grantErr } = await db
    .from("mod_notes_grants")
    .select("user_id")
    .eq("note_id", note.id);
  if (grantErr) throw new Error(`notes mentionables grants: ${grantErr.message}`);
  for (const g of grants) ids.add(g.user_id);

  const { data: ws, error: wsErr } = await db
    .from("mod_notes_workspaces")
    .select("kind, org_id")
    .eq("id", note.workspace_id)
    .maybeSingle();
  if (wsErr) throw new Error(`notes mentionables workspace: ${wsErr.message}`);

  if (ws?.kind === "company" && ws.org_id) {
    const { data: members, error: memErr } = await db
      .from("memberships")
      .select("user_id")
      .eq("org_id", ws.org_id);
    if (memErr) {
      throw new Error(`notes mentionables members: ${memErr.message}`);
    }
    for (const m of members) ids.add(m.user_id);
  }

  const { data: commenters, error: cErr } = await db
    .from("mod_notes_comments")
    .select("created_by")
    .eq("note_id", note.id);
  if (cErr) throw new Error(`notes mentionables commenters: ${cErr.message}`);
  for (const c of commenters) ids.add(c.created_by);

  const idList = [...ids];
  if (idList.length === 0) return [];

  const { data: profiles, error: pErr } = await db
    .from("profiles")
    .select("id, display_name, avatar_url, email")
    .in("id", idList);
  if (pErr) throw new Error(`notes mentionables profiles: ${pErr.message}`);

  return [...(profiles ?? [])]
    .map((p) => ({
      id: p.id,
      display_name: p.display_name,
      avatar_url: p.avatar_url,
      email: p.email,
    }))
    .sort((a, b) => {
      const an = (a.display_name ?? a.email ?? "").toLowerCase();
      const bn = (b.display_name ?? b.email ?? "").toLowerCase();
      return an.localeCompare(bn);
    });
}
