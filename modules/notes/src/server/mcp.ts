import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

import type {
  ModMcpContext,
  ModMcpExtension,
  ModMcpTool,
} from "@acme/mod-kit/server";
import { defineMcpTool } from "@acme/mod-kit/server";
import { getModuleSettings } from "@acme/mod-kit/payload";
import { decodeCursor, pageOf, pageSize, toolError } from "@acme/mod-kit/mcp";

import type { NotesSettings } from "../payload/settings";
import { settings } from "../payload/settings";
import { noteVisibilitySchema } from "../validators/note";
import type { NotesMcpGrant } from "./mcp-helpers";
import {
  assertUuid,
  assertWorkspaceAllowed,
  caller,
  extractTextFromPlate,
  newId,
  noteDetail,
  noteSummary,
  parseContentInput,
  parseDiscussions,
  type NoteDiscussion,
  type NoteItemRow,
} from "./mcp-helpers";

/**
 * Notes remote-MCP tools (`notes_*`, manifest `server.mcp: true`). Staff and
 * partners (when `authorize` scopes them to a company workspace) manage
 * folders, notes, templates, share links and discussions through Supabase
 * with `asCaller()` so RLS matches the in-app experience.
 */

class NotesToolError extends Error {}

const fail = (message: string): never => {
  throw new NotesToolError(message);
};

const idSchema = z
  .string()
  .uuid()
  .describe("Document id (UUID from list or search tools).");

const visibilitySchema = noteVisibilitySchema
  .optional()
  .describe("'private' or 'workspace' (defaults per workspace kind).");

async function authorize(
  ctx: ModMcpContext,
): Promise<NotesMcpGrant | null> {
  if (ctx.principal.kind === "staff") {
    return { kind: "staff" };
  }
  if (ctx.principal.kind !== "partner") return null;
  const orgId = ctx.principal.partnerOrgId;
  if (!orgId) return null;
  const { data, error } = await ctx.admin
    .from("mod_notes_workspaces")
    .select("id")
    .eq("kind", "company")
    .eq("org_id", orgId)
    .is("archived_at", null)
    .maybeSingle();
  if (error || !data?.id) return null;
  return { kind: "partner", workspaceIds: [data.id] };
}

async function loadNote(
  ctx: ModMcpContext<NotesMcpGrant>,
  noteId: string,
): Promise<NoteItemRow> {
  assertUuid(noteId, "note id");
  const sb = caller(ctx);
  const { data, error } = await sb
    .from("mod_notes_items")
    .select("*")
    .eq("id", noteId)
    .maybeSingle();
  if (error) fail(error.message);
  if (!data) {
    toolError(
      `No note with id ${noteId}.`,
      "Run notes_search or notes_get with a valid id.",
    );
  }
  assertWorkspaceAllowed(ctx.grant, data.workspace_id);
  return data as NoteItemRow;
}

async function allowPublicShareLinks(
  ctx: ModMcpContext<NotesMcpGrant>,
): Promise<boolean> {
  const s = await getModuleSettings<NotesSettings>(ctx.payload, settings);
  return s.allowPublicShareLinks !== false;
}

function shareToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return { token, tokenHash };
}

/* -------------------------------------------------------------------------- */
/* Notes                                                                      */
/* -------------------------------------------------------------------------- */

const searchNotes = defineMcpTool({
  name: "notes_search",
  title: "Search notes",
  description:
    "Search notes by title and body text in workspaces you can access. " +
    "Optional workspace_id scopes the search.",
  readOnly: true,
  asCaller: true,
  inputSchema: {
    query: z.string().min(1).describe("Text to match in title or body."),
    workspace_id: z
      .string()
      .uuid()
      .optional()
      .describe("Limit to one workspace."),
    folder_id: z
      .string()
      .uuid()
      .nullable()
      .optional()
      .describe("Limit to a folder (null for root)."),
    limit: z.number().int().min(1).max(100).optional(),
    after: z
      .string()
      .optional()
      .describe("Pagination cursor from a previous notes_search."),
  },
  run: async (args, ctx) => {
    const sb = caller(ctx);
    const limit = pageSize(args.limit);
    const q = args.query.trim().toLowerCase();

    let workspaceId = args.workspace_id;
    if (!workspaceId) {
      const { data: ws, error: wsErr } = await sb.rpc(
        "mod_notes_ensure_workspace",
        { _org: undefined },
      );
      if (wsErr) fail(wsErr.message);
      workspaceId = (ws as { id?: string } | null)?.id;
      if (!workspaceId) fail("Could not resolve a notes workspace.");
    }
    assertWorkspaceAllowed(ctx.grant, workspaceId);

    let query = sb
      .from("mod_notes_items")
      .select(
        "id, workspace_id, folder_id, created_by, title, content, icon, visibility, template_id, created_at, updated_at",
      )
      .eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(500);

    if (args.folder_id !== undefined) {
      query =
        args.folder_id === null
          ? query.is("folder_id", null)
          : query.eq("folder_id", args.folder_id);
    }

    const { data, error } = await query;
    if (error) fail(error.message);
    let matched = ((data ?? []) as NoteItemRow[]).filter((row) => {
      const titleHit = row.title.toLowerCase().includes(q);
      const bodyHit = extractTextFromPlate(row.content)
        .toLowerCase()
        .includes(q);
      return titleHit || bodyHit;
    });

    if (args.after) {
      const cur = decodeCursor(args.after);
      const ts = cur.v[0];
      if (typeof ts !== "string") toolError("Invalid cursor.");
      matched = matched.filter((row) => {
        if (row.updated_at < ts) return true;
        if (row.updated_at > ts) return false;
        return row.id < cur.id;
      });
    }

    const page = pageOf(matched, limit, (row) => ({
      v: [row.updated_at],
      id: row.id,
    }));
    return {
      items: page.items.map(noteSummary),
      next_cursor: page.next_cursor,
    };
  },
});

const getNote = defineMcpTool({
  name: "notes_get",
  title: "Get note",
  description: "Fetch one note by id (title, Plate content, visibility).",
  readOnly: true,
  asCaller: true,
  inputSchema: { id: idSchema },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async ({ id }, ctx) => noteDetail(await loadNote(ctx, id)),
});

const createNote = defineMcpTool({
  name: "notes_create",
  title: "Create note",
  description:
    "Create a note. Pass content_json (Plate array) or content_markdown. " +
    "workspace_id defaults to your current notes workspace.",
  asCaller: true,
  inputSchema: {
    title: z.string().trim().min(1).max(300).optional(),
    workspace_id: z.string().uuid().optional(),
    folder_id: z.string().uuid().nullable().optional(),
    visibility: visibilitySchema,
    content_markdown: z.string().optional(),
    content_json: z.array(z.record(z.string(), z.unknown())).optional(),
    template_id: z.string().uuid().nullable().optional(),
    icon: z.string().max(32).nullable().optional(),
  },
  run: async (args, ctx) => {
    const sb = caller(ctx);
    let workspaceId = args.workspace_id;
    if (!workspaceId) {
      const { data: ws, error } = await sb.rpc("mod_notes_ensure_workspace", {
        _org: undefined,
      });
      if (error) fail(error.message);
      workspaceId = (ws as { id?: string } | null)?.id;
      if (!workspaceId) fail("Could not resolve a notes workspace.");
    }
    assertWorkspaceAllowed(ctx.grant, workspaceId);

    let title = args.title?.trim() || "Untitled";
    let content = parseContentInput({
      contentMarkdown: args.content_markdown,
      contentJson: args.content_json,
    });
    let icon = args.icon ?? null;
    let templateId = args.template_id ?? null;

    if (templateId) {
      const { data: tpl, error: tplErr } = await sb
        .from("mod_notes_templates")
        .select("*")
        .eq("id", templateId)
        .single();
      if (tplErr) fail(tplErr.message);
      content = tpl.content ?? content;
      icon = icon ?? tpl.icon;
      if (!args.title) title = tpl.name;
    }

    const { data, error } = await sb
      .from("mod_notes_items")
      .insert({
        workspace_id: workspaceId,
        folder_id: args.folder_id ?? null,
        created_by: ctx.userId,
        title,
        content,
        icon,
        visibility: args.visibility,
        template_id: templateId,
      })
      .select("*")
      .single();
    if (error) fail(error.message);
    return noteDetail(data as NoteItemRow);
  },
});

const updateNote = defineMcpTool({
  name: "notes_update",
  title: "Update note",
  description: "Update a note's title, content, folder, or visibility.",
  asCaller: true,
  inputSchema: {
    id: idSchema,
    title: z.string().trim().min(1).max(300).optional(),
    folder_id: z.string().uuid().nullable().optional(),
    visibility: visibilitySchema,
    content_markdown: z.string().optional(),
    content_json: z.array(z.record(z.string(), z.unknown())).optional(),
    icon: z.string().max(32).nullable().optional(),
  },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async (args, ctx) => {
    await loadNote(ctx, args.id);
    const patch: Record<string, unknown> = {};
    if (args.title !== undefined) patch.title = args.title;
    if (args.folder_id !== undefined) patch.folder_id = args.folder_id;
    if (args.visibility !== undefined) patch.visibility = args.visibility;
    if (args.icon !== undefined) patch.icon = args.icon;
    if (args.content_markdown !== undefined || args.content_json !== undefined) {
      patch.content = parseContentInput({
        contentMarkdown: args.content_markdown,
        contentJson: args.content_json,
      });
    }
    if (Object.keys(patch).length === 0) {
      toolError("Nothing to update.", "Set at least one field to change.");
    }
    const sb = caller(ctx);
    const { data, error } = await sb
      .from("mod_notes_items")
      .update(patch)
      .eq("id", args.id)
      .select("*")
      .single();
    if (error) fail(error.message);
    return noteDetail(data as NoteItemRow);
  },
});

const deleteNote = defineMcpTool({
  name: "notes_delete",
  title: "Delete note",
  description:
    "Permanently delete a note (hard delete). Authors and staff may delete.",
  destructive: true,
  idempotent: true,
  asCaller: true,
  inputSchema: {
    id: idSchema,
  },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async ({ id }, ctx) => {
    await loadNote(ctx, id);
    const sb = caller(ctx);
    const { error } = await sb.from("mod_notes_items").delete().eq("id", id);
    if (error) fail(error.message);
    return { deleted: true, id };
  },
});

/* -------------------------------------------------------------------------- */
/* Folders                                                                    */
/* -------------------------------------------------------------------------- */

const listFolders = defineMcpTool({
  name: "notes_list_folders",
  title: "List folders",
  description: "List folders in a notes workspace.",
  readOnly: true,
  asCaller: true,
  inputSchema: {
    workspace_id: z
      .string()
      .uuid()
      .optional()
      .describe("Defaults to your current workspace."),
    parent_id: z
      .string()
      .uuid()
      .nullable()
      .optional()
      .describe("Parent folder; omit for all, null for root only."),
  },
  run: async (args, ctx) => {
    const sb = caller(ctx);
    let workspaceId = args.workspace_id;
    if (!workspaceId) {
      const { data: ws, error } = await sb.rpc("mod_notes_ensure_workspace", {
        _org: undefined,
      });
      if (error) fail(error.message);
      workspaceId = (ws as { id?: string } | null)?.id;
      if (!workspaceId) fail("Could not resolve a notes workspace.");
    }
    assertWorkspaceAllowed(ctx.grant, workspaceId);

    let q = sb
      .from("mod_notes_folders")
      .select("id, workspace_id, parent_id, name, created_at, updated_at")
      .eq("workspace_id", workspaceId)
      .order("name", { ascending: true });
    if (args.parent_id !== undefined) {
      q =
        args.parent_id === null
          ? q.is("parent_id", null)
          : q.eq("parent_id", args.parent_id);
    }
    const { data, error } = await q;
    if (error) fail(error.message);
    return { items: data ?? [] };
  },
});

const createFolder = defineMcpTool({
  name: "notes_create_folder",
  title: "Create folder",
  description: "Create a folder in a notes workspace.",
  asCaller: true,
  inputSchema: {
    name: z.string().trim().min(1).max(200),
    workspace_id: z.string().uuid().optional(),
    parent_id: z.string().uuid().nullable().optional(),
  },
  run: async (args, ctx) => {
    const sb = caller(ctx);
    let workspaceId = args.workspace_id;
    if (!workspaceId) {
      const { data: ws, error } = await sb.rpc("mod_notes_ensure_workspace", {
        _org: undefined,
      });
      if (error) fail(error.message);
      workspaceId = (ws as { id?: string } | null)?.id;
      if (!workspaceId) fail("Could not resolve a notes workspace.");
    }
    assertWorkspaceAllowed(ctx.grant, workspaceId);

    const { data, error } = await sb
      .from("mod_notes_folders")
      .insert({
        workspace_id: workspaceId,
        parent_id: args.parent_id ?? null,
        name: args.name,
        created_by: ctx.userId,
      })
      .select("*")
      .single();
    if (error) fail(error.message);
    return data;
  },
});

/* -------------------------------------------------------------------------- */
/* Templates                                                                  */
/* -------------------------------------------------------------------------- */

const listTemplates = defineMcpTool({
  name: "notes_list_templates",
  title: "List templates",
  description: "List note templates in a workspace (New ▾ picker).",
  readOnly: true,
  asCaller: true,
  inputSchema: {
    workspace_id: z.string().uuid().optional(),
  },
  run: async (args, ctx) => {
    const sb = caller(ctx);
    let workspaceId = args.workspace_id;
    if (!workspaceId) {
      const { data: ws, error } = await sb.rpc("mod_notes_ensure_workspace", {
        _org: undefined,
      });
      if (error) fail(error.message);
      workspaceId = (ws as { id?: string } | null)?.id;
      if (!workspaceId) fail("Could not resolve a notes workspace.");
    }
    assertWorkspaceAllowed(ctx.grant, workspaceId);

    const { data, error } = await sb
      .from("mod_notes_templates")
      .select(
        "id, workspace_id, name, icon, position, is_default, created_at, updated_at",
      )
      .eq("workspace_id", workspaceId)
      .order("position", { ascending: true });
    if (error) fail(error.message);
    return { items: data ?? [] };
  },
});

const createTemplate = defineMcpTool({
  name: "notes_create_template",
  title: "Create template",
  description:
    "Create a note template with default Plate content for the New menu.",
  asCaller: true,
  inputSchema: {
    name: z.string().trim().min(1).max(200),
    workspace_id: z.string().uuid().optional(),
    icon: z.string().max(32).nullable().optional(),
    is_default: z.boolean().optional(),
    content_markdown: z.string().optional(),
    content_json: z.array(z.record(z.string(), z.unknown())).optional(),
    position: z.number().int().optional(),
  },
  run: async (args, ctx) => {
    const sb = caller(ctx);
    let workspaceId = args.workspace_id;
    if (!workspaceId) {
      const { data: ws, error } = await sb.rpc("mod_notes_ensure_workspace", {
        _org: undefined,
      });
      if (error) fail(error.message);
      workspaceId = (ws as { id?: string } | null)?.id;
      if (!workspaceId) fail("Could not resolve a notes workspace.");
    }
    assertWorkspaceAllowed(ctx.grant, workspaceId);

    const content = parseContentInput({
      contentMarkdown: args.content_markdown,
      contentJson: args.content_json,
    });

    const { data, error } = await sb
      .from("mod_notes_templates")
      .insert({
        workspace_id: workspaceId,
        name: args.name,
        icon: args.icon ?? null,
        content,
        position: args.position ?? 0,
        is_default: args.is_default ?? false,
        created_by: ctx.userId,
      })
      .select("*")
      .single();
    if (error) fail(error.message);
    return data;
  },
});

/* -------------------------------------------------------------------------- */
/* Share links                                                                */
/* -------------------------------------------------------------------------- */

const shareNote = defineMcpTool({
  name: "notes_share",
  title: "Share note",
  description:
    "Create a public view-only share link for a note, or revoke an existing " +
    "link. When staff disabled public links in Modules → Notes, creation fails.",
  asCaller: true,
  inputSchema: {
    note_id: idSchema,
    revoke_link_id: z
      .string()
      .uuid()
      .optional()
      .describe("Revoke this link instead of creating one."),
    expires_at: z
      .string()
      .datetime()
      .optional()
      .describe("Optional ISO expiry for a new link."),
  },
  auditRefs: (args) => ({ id: String(args.note_id) }),
  run: async (args, ctx) => {
    const note = await loadNote(ctx, args.note_id);
    const sb = caller(ctx);

    if (args.revoke_link_id) {
      const { error } = await sb
        .from("mod_notes_share_links")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", args.revoke_link_id)
        .eq("note_id", args.note_id);
      if (error) fail(error.message);
      return { revoked: true, link_id: args.revoke_link_id };
    }

    if (!(await allowPublicShareLinks(ctx))) {
      toolError(
        "Public share links are disabled for this site.",
        "Ask an admin to enable Allow public share links under Modules → Notes, " +
          "or share by setting visibility to workspace.",
      );
    }

    const { token, tokenHash } = shareToken();
    const { data, error } = await sb
      .from("mod_notes_share_links")
      .insert({
        note_id: note.id,
        workspace_id: note.workspace_id,
        token_hash: tokenHash,
        created_by: ctx.userId,
        expires_at: args.expires_at ?? null,
      })
      .select(
        "id, note_id, workspace_id, created_at, expires_at, revoked_at",
      )
      .single();
    if (error) fail(error.message);

    const base = ctx.origin.replace(/\/$/, "");
    const url = `${base}/notes/share/${token}`;
    return {
      link: data,
      url,
      instructions:
        "Anyone with this URL can read the note (view-only). Revoke with " +
        "notes_share and revoke_link_id.",
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Comments (discussions json on the note row)                                */
/* -------------------------------------------------------------------------- */

const listComments = defineMcpTool({
  name: "notes_list_comments",
  title: "List note comments",
  description:
    "List discussions and comments stored on a note (Plate discussion sync).",
  readOnly: true,
  asCaller: true,
  inputSchema: {
    note_id: idSchema,
    include_resolved: z.boolean().optional(),
  },
  auditRefs: (args) => ({ id: String(args.note_id) }),
  run: async (args, ctx) => {
    const note = await loadNote(ctx, args.note_id);
    let discussions = parseDiscussions(note.discussions);
    if (!args.include_resolved) {
      discussions = discussions.filter((d) => !d.isResolved);
    }
    return { note_id: note.id, discussions };
  },
});

const addComment = defineMcpTool({
  name: "notes_add_comment",
  title: "Add note comment",
  description:
    "Add a comment to a new or existing discussion on a note. Creates a " +
    "discussion when discussion_id is omitted.",
  asCaller: true,
  inputSchema: {
    note_id: idSchema,
    body: z.string().trim().min(1).max(10_000),
    discussion_id: z.string().min(1).optional(),
    document_content: z
      .string()
      .optional()
      .describe("Optional anchor label (e.g. block text snippet)."),
  },
  auditRefs: (args) => ({ id: String(args.note_id) }),
  run: async (args, ctx) => {
    const note = await loadNote(ctx, args.note_id);
    const discussions = parseDiscussions(note.discussions);
    const now = new Date().toISOString();
    const commentId = newId();
    let discussionId = args.discussion_id;
    let discussion: NoteDiscussion;

    if (discussionId) {
      const existing = discussions.find((d) => d.id === discussionId);
      if (!existing) {
        toolError(
          `No discussion ${discussionId} on this note.`,
          "Omit discussion_id to start a new thread.",
        );
      }
      discussion = existing;
    } else {
      discussionId = newId();
      discussion = {
        id: discussionId,
        comments: [],
        createdAt: now,
        isResolved: false,
        userId: ctx.userId,
        documentContent: args.document_content,
      };
      discussions.push(discussion);
    }

    discussion.comments.push({
      id: commentId,
      discussionId,
      userId: ctx.userId,
      body: args.body,
      createdAt: now,
    });

    const sb = caller(ctx);
    const { error } = await sb
      .from("mod_notes_items")
      .update({ discussions: discussions as unknown })
      .eq("id", note.id);
    if (error) fail(error.message);

    return {
      note_id: note.id,
      discussion_id: discussionId,
      comment: {
        id: commentId,
        body: args.body,
        created_at: now,
        user_id: ctx.userId,
      },
    };
  },
});

/* -------------------------------------------------------------------------- */

const tools: ModMcpTool[] = [
  searchNotes,
  getNote,
  createNote,
  updateNote,
  deleteNote,
  listFolders,
  createFolder,
  listTemplates,
  createTemplate,
  shareNote,
  listComments,
  addComment,
];

export const mcp: ModMcpExtension = {
  partners: true,
  authorize,
  instructions:
    "Notes tools (notes_*) manage workspace notes: folders, Plate documents, " +
    "templates, public share links, and discussions. Use asCaller-backed tools " +
    "for the same access as the web app; partners are limited to their company " +
    "workspace.",
  tools,
};

export { NotesToolError };