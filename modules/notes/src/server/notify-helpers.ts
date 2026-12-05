import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";
import {
  defineNotificationCategories,
  notify,
} from "@acme/mod-notifications/server";

import { mergeMentionRecipients } from "../mention-utils";

export const NOTES_NOTIFICATION_CATEGORIES = defineNotificationCategories({
  commentCreated: {
    key: "notes.comment.created",
    label: "Note comments",
  },
  shared: {
    key: "notes.shared",
    label: "Notes shared with you",
  },
});

export function notesServiceClient(): SupabaseClient<Database> {
  const url =
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SECRET_KEY ??
    "";
  if (!url || !key) {
    throw new Error("notes: SUPABASE_SERVICE_ROLE_KEY is not set");
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface CommentNotifyContext {
  commentId: string;
  noteId: string;
  actorId: string;
  title: string;
  body: string;
  /** Explicit @mentions (profile ids) — always notified in addition to base rules. */
  mentionedUserIds?: string[];
}

/** Mirrors mod_notes_emit_comment_notifications recipient rules. */
export async function collectCommentRecipientIds(
  db: SupabaseClient<Database>,
  noteId: string,
  actorId: string,
): Promise<string[]> {
  const { data: note, error } = await db
    .from("mod_notes_items")
    .select("id, created_by, workspace_id, visibility, notify_level")
    .eq("id", noteId)
    .maybeSingle();
  if (error) throw new Error(`notes comment recipients: ${error.message}`);
  if (!note) return [];

  const ids = new Set<string>();
  if (note.created_by !== actorId) {
    ids.add(note.created_by);
  }

  if (note.notify_level === "none") {
    return [...ids];
  }

  const { data: grants, error: grantErr } = await db
    .from("mod_notes_grants")
    .select("user_id")
    .eq("note_id", noteId);
  if (grantErr) throw new Error(`notes comment grants: ${grantErr.message}`);
  for (const g of grants) {
    if (g.user_id !== actorId && g.user_id !== note.created_by) {
      ids.add(g.user_id);
    }
  }

  if (note.notify_level !== "all" || note.visibility !== "workspace") {
    return [...ids];
  }

  const { data: ws, error: wsErr } = await db
    .from("mod_notes_workspaces")
    .select("kind, org_id")
    .eq("id", note.workspace_id)
    .maybeSingle();
  if (wsErr) throw new Error(`notes comment workspace: ${wsErr.message}`);
  if (ws?.kind === "company" && ws.org_id) {
    const { data: members, error: memErr } = await db
      .from("memberships")
      .select("user_id")
      .eq("org_id", ws.org_id);
    if (memErr) throw new Error(`notes comment members: ${memErr.message}`);
    for (const m of members) {
      if (m.user_id !== actorId && m.user_id !== note.created_by) {
        ids.add(m.user_id);
      }
    }
  }

  return [...ids];
}

/**
 * Push + in-app for comment recipients. Call before inserting the comment row
 * so dedupe keys match the SQL trigger (second insert is skipped, push runs).
 */
export async function notifyCommentRecipients(
  db: SupabaseClient<Database>,
  ctx: CommentNotifyContext,
): Promise<void> {
  const baseIds = await collectCommentRecipientIds(
    db,
    ctx.noteId,
    ctx.actorId,
  );
  const recipientIds = mergeMentionRecipients(
    baseIds,
    ctx.mentionedUserIds ?? [],
    ctx.actorId,
  );
  const url = `/a/notes/${ctx.noteId}`;
  await Promise.all(
    recipientIds.map((userId) =>
      notify(db, {
        userId,
        category: NOTES_NOTIFICATION_CATEGORIES.commentCreated.key,
        title: ctx.title,
        body: ctx.body,
        url,
        dedupeKey: `notes-comment:${ctx.commentId}:${userId}`,
        actorId: ctx.actorId,
        entity: { type: "note", id: ctx.noteId },
        sourceModule: "notes",
      }),
    ),
  );
}

export async function notifyShareRecipient(
  db: SupabaseClient<Database>,
  input: {
    noteId: string;
    userId: string;
    invitedBy: string;
    title: string;
    body: string;
  },
): Promise<void> {
  await notify(db, {
    userId: input.userId,
    category: NOTES_NOTIFICATION_CATEGORIES.shared.key,
    title: input.title,
    body: input.body,
    url: `/a/notes/${input.noteId}`,
    dedupeKey: `notes-share:${input.noteId}:${input.userId}`,
    actorId: input.invitedBy,
    entity: { type: "note", id: input.noteId },
    sourceModule: "notes",
  });
}
