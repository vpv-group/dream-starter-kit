import "server-only";

import { createHash, randomUUID } from "node:crypto";

import type { Json } from "@acme/api";
import type { ModPublicRouteTable, ModRouteTable } from "@acme/mod-kit/server";
import { getModuleSettings } from "@acme/mod-kit/payload";

import type { NotesSettings } from "../payload/settings";
import { settings } from "../payload/settings";
import { createCommentInputSchema } from "../validators/comment";
import { shareNoteInputSchema } from "../validators/grant";
import { listNoteMentionables } from "./list-mentionables";
import {
  extractMentionUserIds,
  plateValueToPlainText,
} from "../mention-utils";
import {
  notesServiceClient,
  notifyCommentRecipients,
  notifyShareRecipient,
} from "./notify-helpers";

export { mcp } from "./mcp";

const json = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status });

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export const routes: ModRouteTable = {
  "GET /config": async (_req, ctx) => {
    const s = await getModuleSettings<NotesSettings>(
      await ctx.getPayload(),
      settings,
    );
    return Response.json({
      defaultEditorStyle: s.defaultEditorStyle,
      allowPublicShareLinks: s.allowPublicShareLinks !== false,
    });
  },

  "GET /ping": async (_req, ctx) => {
    const s = await getModuleSettings<NotesSettings>(
      await ctx.getPayload(),
      settings,
    );
    return Response.json({
      ok: true,
      user: ctx.user.id,
      defaultEditorStyle: s.defaultEditorStyle,
    });
  },

  "GET /mentionables": async (req, ctx) => {
    const noteId = new URL(req.url).searchParams.get("noteId");
    if (!noteId) {
      return json(400, { error: "noteId is required" });
    }
    const { data: note, error: noteErr } = await ctx.supabase
      .from("mod_notes_items")
      .select("id, created_by, workspace_id")
      .eq("id", noteId)
      .maybeSingle();
    if (noteErr || !note) {
      return json(404, { error: "Note not found" });
    }
    const svc = notesServiceClient();
    const people = await listNoteMentionables(svc, note);
    return Response.json({ people });
  },

  "POST /comments": async (req, ctx) => {
    const parsed = createCommentInputSchema.safeParse(
      await req.json().catch(() => null),
    );
    if (parsed.success === false) {
      return json(400, { error: "Invalid request" });
    }
    const input = parsed.data;
    const commentId = input.commentId ?? randomUUID();
    const discussionId =
      input.discussionId ?? input.discussionIdClient ?? randomUUID();

    const { data: note, error: noteErr } = await ctx.supabase
      .from("mod_notes_items")
      .select("id, title, workspace_id")
      .eq("id", input.noteId)
      .single();
    if (noteErr) {
      return json(404, { error: "Note not found" });
    }
    if (note.workspace_id !== input.workspaceId) {
      return json(400, { error: "Workspace mismatch" });
    }

    const mentionedUserIds = extractMentionUserIds(input.contentRich);
    const fromRich = plateValueToPlainText(input.contentRich);
    const trimmedBody = (input.body?.trim() || fromRich).trim();
    const bodyExcerpt =
      trimmedBody.length > 0 ? trimmedBody : "Someone commented on a note.";
    const svc = notesServiceClient();
    await notifyCommentRecipients(svc, {
      commentId,
      noteId: input.noteId,
      actorId: ctx.user.id,
      title: "New comment",
      body: bodyExcerpt,
      mentionedUserIds,
    });

    if (!input.discussionId) {
      const { error: discErr } = await ctx.supabase
        .from("mod_notes_discussions")
        .insert({
          id: discussionId,
          note_id: input.noteId,
          workspace_id: input.workspaceId,
          document_content: input.documentContent ?? null,
          created_by: ctx.user.id,
        });
      if (discErr) {
        return json(400, { error: discErr.message });
      }
    }

    const { data: comment, error: commentErr } = await ctx.supabase
      .from("mod_notes_comments")
      .insert({
        id: commentId,
        discussion_id: discussionId,
        note_id: input.noteId,
        workspace_id: input.workspaceId,
        parent_id: input.parentId ?? null,
        created_by: ctx.user.id,
        content_rich: input.contentRich as unknown as Json,
        body: trimmedBody.length > 0 ? trimmedBody : null,
      })
      .select("*")
      .single();
    if (commentErr) {
      return json(400, { error: commentErr.message });
    }

    return Response.json({ comment, discussionId });
  },

  "POST /share": async (req, ctx) => {
    const parsed = shareNoteInputSchema.safeParse(
      await req.json().catch(() => null),
    );
    if (parsed.success === false) {
      return json(400, { error: "Invalid request" });
    }
    const input = parsed.data;
    const grantId = input.grantId ?? randomUUID();

    const { data: note, error: noteErr } = await ctx.supabase
      .from("mod_notes_items")
      .select("id, title, workspace_id, created_by")
      .eq("id", input.noteId)
      .single();
    if (noteErr) {
      return json(404, { error: "Note not found" });
    }
    if (note.workspace_id !== input.workspaceId) {
      return json(400, { error: "Workspace mismatch" });
    }
    if (note.created_by !== ctx.user.id) {
      const { data: staff } = await ctx.supabase
        .from("profiles")
        .select("is_staff")
        .eq("id", ctx.user.id)
        .maybeSingle();
      if (!staff?.is_staff) {
        return json(403, { error: "Only the note author can share" });
      }
    }

    const svc = notesServiceClient();
    const email = input.email.toLowerCase();
    let inviteeId: string | null = null;

    const { data: profile } = await svc
      .from("profiles")
      .select("id")
      .ilike("email", email)
      .maybeSingle();
    if (profile?.id) {
      inviteeId = profile.id;
    } else {
      let page = 1;
      while (page <= 5 && !inviteeId) {
        const { data: listed } = await svc.auth.admin.listUsers({
          page,
          perPage: 200,
        });
        const match = listed.users.find(
          (u) => u.email?.toLowerCase() === email,
        );
        if (match?.id) inviteeId = match.id;
        if (!listed.users.length || listed.users.length < 200) break;
        page += 1;
      }
    }

    if (!inviteeId) {
      return json(404, { error: "No account found for that email" });
    }
    if (inviteeId === ctx.user.id) {
      return json(400, { error: "You already have access to this note" });
    }

    // Client-portal / company notes: only staff, partners, and members of
    // that workspace — not arbitrary accounts site-wide.
    const { data: ws } = await svc
      .from("mod_notes_workspaces")
      .select("kind")
      .eq("id", note.workspace_id)
      .maybeSingle();
    if (ws?.kind === "company") {
      const people = await listNoteMentionables(svc, note);
      if (!people.some((p) => p.id === inviteeId)) {
        return json(403, {
          error:
            "That person is not staff, a partner, or a member of this workspace",
        });
      }
    }

    const shareTitle = "Note shared with you";
    const trimmedTitle = note.title.trim();
    const shareBody =
      trimmedTitle.length > 0 ? trimmedTitle : "A note was shared with you.";
    await notifyShareRecipient(svc, {
      noteId: input.noteId,
      userId: inviteeId,
      invitedBy: ctx.user.id,
      title: shareTitle,
      body: shareBody,
    });

    const { data: grant, error: grantErr } = await ctx.supabase
      .from("mod_notes_grants")
      .upsert(
        {
          id: grantId,
          note_id: input.noteId,
          workspace_id: input.workspaceId,
          user_id: inviteeId,
          role: input.role,
          invited_by: ctx.user.id,
        },
        { onConflict: "note_id,user_id" },
      )
      .select("*")
      .single();
    if (grantErr) {
      return json(400, { error: grantErr.message });
    }

    return Response.json({ grant });
  },

  "POST /ai/command": async (req) => {
    const { notesAiCommand } = await import("./ai-adapters/command");
    return notesAiCommand(req);
  },
  "POST /ai/copilot": async (req) => {
    const { notesAiCopilot } = await import("./ai-adapters/copilot");
    return notesAiCopilot(req);
  },
};

/** Public view-only note by share token (hashed server-side). */
export const publicRoutes: ModPublicRouteTable = {
  "GET /share/*": async (_req, ctx) => {
    const s = await getModuleSettings<NotesSettings>(
      await ctx.getPayload(),
      settings,
    );
    if (s.allowPublicShareLinks === false) {
      return json(404, { error: "Public share links are disabled" });
    }
    const token = ctx.params["*"]?.split("/").filter(Boolean).pop();
    if (!token || token.length < 16) {
      return json(400, { error: "Invalid token" });
    }
    const tokenHash = sha256Hex(token);
    const db = notesServiceClient();
    const { data, error } = await db.rpc("mod_notes_resolve_share", {
      _token_hash: tokenHash,
    });
    if (error) {
      return json(500, { error: error.message });
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      return json(404, { error: "Link expired or revoked" });
    }
    return Response.json({ note: row });
  },
};
