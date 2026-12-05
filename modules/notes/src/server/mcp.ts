import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

import type { Database, Json } from "@acme/api";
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
  type NoteDiscussion,
  type NoteItemRow,
} from "./mcp-helpers";

type NoteItemUpdate =
  Database["public"]["Tables"]["mod_notes_items"]["Update"];
type TemplateInsert =
  Database["public"]["Tables"]["mod_notes_templates"]["Insert"];

class NotesToolError extends Error {}

function fail(message: string): never {
  throw new NotesToolError(message);
}

function requireWorkspaceId(id: string | undefined | null): string {
  if (typeof id !== "string" || id === "") {
    fail("Could not resolve a notes workspace.");
  }
  return id;
}

function defineNotesTool<S extends z.ZodRawShape>(
  tool: ModMcpTool<S, NotesMcpGrant>,
): ModMcpTool {
  return defineMcpTool(tool);
}

async function resolveWorkspaceId(
  sb: ReturnType<ModMcpContext<NotesMcpGrant>["asCaller"]>,
  explicit?: string,
): Promise<string> {
  if (explicit) return explicit;
  const { data: ws, error } = await sb.rpc("mod_notes_ensure_workspace", {
    _org: undefined,
  });
  if (error) fail(error.message);
  return requireWorkspaceId((ws as { id?: string } | null)?.id);
}

/**
 * Notes remote-MCP tools (`notes_*`, manifest `server.mcp: true`). Staff and
 * partners (when `authorize` scopes them to a company workspace) manage
 * folders, notes, templates, share links and discussions through Supabase
 * with `asCaller()` so RLS matches the in-app experience.
 */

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
  // Every tool acts as the caller. Without caller tokens there are none.
  if (!ctx.callerAvailable) return null;
  const access = await ctx.asCaller().rpc("mod_notes_access_ok");
  if (access.error) {
    throw new Error(
      `notes: couldn't check access (${access.error.message})`,
    );
  }
  if (access.data !== true) return null;

  if (ctx.principal.kind === "partner") {
    const orgId = ctx.principal.partnerOrgId;
    if (!orgId) return null;
    const { data, error } = await ctx.asCaller()
      .from("mod_notes_workspaces")
      .select("id")
      .eq("kind", "company")
      .eq("org_id", orgId)
      .is("archived_at", null)
      .maybeSingle();
    if (error || !data?.id) return null;
    return { kind: "partner", workspaceIds: [data.id] };
  }
  return { kind: "staff" };
}

async function ensureWorkspaceId(
  ctx: ModMcpContext<NotesMcpGrant>,
  explicit?: string,
): Promise<string> {
  if (explicit) {
    assertWorkspaceAllowed(ctx.grant, explicit);
    return explicit;
  }
  const id = await resolveWorkspaceId(caller(ctx), undefined);
  assertWorkspaceAllowed(ctx.grant, id);
  return id;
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
  ctx: ModMcpContext,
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

const searchNotes = defineNotesTool({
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

    const workspaceId = await resolveWorkspaceId(sb, args.workspace_id);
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

const getNote = defineNotesTool({
  name: "notes_get",
  title: "Get note",
  description: "Fetch one note by id (title, Plate content, visibility).",
  readOnly: true,
  asCaller: true,
  inputSchema: { id: idSchema },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async ({ id }, ctx) => noteDetail(await loadNote(ctx, id)),
});

const createNote = defineNotesTool({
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
    const workspaceId = await resolveWorkspaceId(sb, args.workspace_id);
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
      const templateRow = tpl;
      if (!templateRow) fail("Template not found.");
      content = templateRow.content ?? content;
      icon = icon ?? templateRow.icon;
      if (!args.title) title = templateRow.name;
    }

    const { data, error } = await sb
      .from("mod_notes_items")
      .insert({
        workspace_id: workspaceId,
        folder_id: args.folder_id ?? null,
        created_by: ctx.userId,
        title,
        content: content as Json,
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

const updateNote = defineNotesTool({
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
    const patch: NoteItemUpdate = {};
    if (args.title !== undefined) patch.title = args.title;
    if (args.folder_id !== undefined) patch.folder_id = args.folder_id;
    if (args.visibility !== undefined) patch.visibility = args.visibility;
    if (args.icon !== undefined) patch.icon = args.icon;
    if (args.content_markdown !== undefined || args.content_json !== undefined) {
      patch.content = parseContentInput({
        contentMarkdown: args.content_markdown,
        contentJson: args.content_json,
      }) as Json;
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

const deleteNote = defineNotesTool({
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

const listFolders = defineNotesTool({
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
    const workspaceId = await resolveWorkspaceId(sb, args.workspace_id);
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

const createFolder = defineNotesTool({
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
    const workspaceId = await resolveWorkspaceId(sb, args.workspace_id);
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

const listTemplates = defineNotesTool({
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
    const workspaceId = await resolveWorkspaceId(sb, args.workspace_id);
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

const createTemplate = defineNotesTool({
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
    const workspaceId = await resolveWorkspaceId(sb, args.workspace_id);
    assertWorkspaceAllowed(ctx.grant, workspaceId);

    const content = parseContentInput({
      contentMarkdown: args.content_markdown,
      contentJson: args.content_json,
    });

    const row: TemplateInsert = {
      workspace_id: workspaceId,
      name: args.name,
      icon: args.icon ?? null,
      content: content as Json,
      position: args.position ?? 0,
      is_default: args.is_default ?? false,
      created_by: ctx.userId,
    };
    const { data, error } = await sb
      .from("mod_notes_templates")
      .insert(row)
      .select("*")
      .single();
    if (error) fail(error.message);
    return data;
  },
});

/* -------------------------------------------------------------------------- */
/* Share links                                                                */
/* -------------------------------------------------------------------------- */

const shareNote = defineNotesTool({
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
/* Comments (mod_notes_discussions + mod_notes_comments)                      */
/* -------------------------------------------------------------------------- */

function mapDiscussionRows(
  discRows: {
    id: string;
    document_content: string | null;
    is_resolved: boolean;
    created_by: string | null;
    created_at: string;
  }[],
  commentRows: {
    id: string;
    discussion_id: string;
    created_by: string;
    body: string | null;
    created_at: string;
  }[],
): NoteDiscussion[] {
  return discRows.map((d) => ({
    id: d.id,
    createdAt: d.created_at,
    isResolved: d.is_resolved,
    userId: d.created_by ?? "",
    documentContent: d.document_content ?? undefined,
    comments: commentRows
      .filter((c) => c.discussion_id === d.id)
      .map((c) => ({
        id: c.id,
        discussionId: c.discussion_id,
        userId: c.created_by,
        body: c.body ?? "",
        createdAt: c.created_at,
      })),
  }));
}

const listComments = defineNotesTool({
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
    await loadNote(ctx, args.note_id);
    const sb = caller(ctx);
    let discQuery = sb
      .from("mod_notes_discussions")
      .select(
        "id, document_content, is_resolved, created_by, created_at",
      )
      .eq("note_id", args.note_id);
    if (!args.include_resolved) {
      discQuery = discQuery.eq("is_resolved", false);
    }
    const { data: discRows, error } = await discQuery;
    if (error) fail(error.message);

    const { data: commentRows, error: cErr } = await sb
      .from("mod_notes_comments")
      .select("id, discussion_id, created_by, body, created_at")
      .eq("note_id", args.note_id)
      .order("created_at", { ascending: true });
    if (cErr) fail(cErr.message);

    const discussions = mapDiscussionRows(discRows ?? [], commentRows ?? []);
    return { note_id: args.note_id, discussions };
  },
});

const addComment = defineNotesTool({
  name: "notes_add_comment",
  title: "Add note comment",
  description:
    "Add a comment to a new or existing discussion on a note. Creates a " +
    "discussion when discussion_id is omitted.",
  asCaller: true,
  inputSchema: {
    note_id: idSchema,
    body: z.string().trim().min(1).max(10_000),
    discussion_id: z.string().uuid().optional(),
    document_content: z
      .string()
      .optional()
      .describe("Optional anchor label (e.g. block text snippet)."),
  },
  auditRefs: (args) => ({ id: String(args.note_id) }),
  run: async (args, ctx) => {
    const note = await loadNote(ctx, args.note_id);
    const sb = caller(ctx);
    const now = new Date().toISOString();
    const commentId = newId();
    let discussionId = args.discussion_id;

    if (discussionId) {
      const { data: existing, error: dErr } = await sb
        .from("mod_notes_discussions")
        .select("id")
        .eq("id", discussionId)
        .eq("note_id", note.id)
        .maybeSingle();
      if (dErr) fail(dErr.message);
      if (!existing) {
        toolError(
          `No discussion ${discussionId} on this note.`,
          "Omit discussion_id to start a new thread.",
        );
      }
    } else {
      discussionId = newId();
      const { error: insertDiscErr } = await sb
        .from("mod_notes_discussions")
        .insert({
          id: discussionId,
          note_id: note.id,
          workspace_id: note.workspace_id,
          document_content: args.document_content ?? null,
          created_by: ctx.userId,
        });
      if (insertDiscErr) fail(insertDiscErr.message);
    }

    const richContent = [
      { type: "p", children: [{ text: args.body }] },
    ] as unknown as Json;
    const { error: commentErr } = await sb.from("mod_notes_comments").insert({
      id: commentId,
      discussion_id: discussionId,
      note_id: note.id,
      workspace_id: note.workspace_id,
      created_by: ctx.userId,
      content_rich: richContent,
      body: args.body,
    });
    if (commentErr) fail(commentErr.message);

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
/* Notion-style list / fetch / move / duplicate / share                       */
/* -------------------------------------------------------------------------- */

const whoami = defineNotesTool({
  name: "notes_whoami",
  title: "Who am I",
  description:
    "The signed-in caller: user id, staff or partner, effective sharing mode, " +
    "and the notes workspaces they can see. Call this first.",
  readOnly: true,
  asCaller: true,
  inputSchema: {},
  run: async (_args, ctx) => {
    const sb = caller(ctx);
    const [mode, staff, workspaces] = await Promise.all([
      sb.rpc("mod_notes_effective_mode"),
      sb.rpc("mod_notes_is_staff"),
      sb
        .from("mod_notes_workspaces")
        .select("id, kind, name, org_id, owner_id, archived_at")
        .order("name", { ascending: true }),
    ]);
    if (mode.error) fail(mode.error.message);
    if (staff.error) fail(staff.error.message);
    if (workspaces.error) fail(workspaces.error.message);
    return {
      user_id: ctx.userId,
      kind: ctx.principal.kind,
      is_staff: staff.data === true,
      mode: mode.data ?? "individual",
      workspaces: workspaces.data ?? [],
    };
  },
});

const listWorkspaces = defineNotesTool({
  name: "notes_list_workspaces",
  title: "List workspaces",
  description:
    "Notes workspaces the caller can open (personal, site, or company).",
  readOnly: true,
  asCaller: true,
  inputSchema: {},
  run: async (_args, ctx) => {
    const { data, error } = await caller(ctx)
      .from("mod_notes_workspaces")
      .select("id, kind, name, org_id, owner_id, archived_at, created_at")
      .order("name", { ascending: true });
    if (error) fail(error.message);
    return { items: data ?? [] };
  },
});

const listNotes = defineNotesTool({
  name: "notes_list",
  title: "List notes",
  description:
    "List notes. scope is private (only yours), shared (workspace-visible), " +
    "recent (newest first), or all. Same access as the file manager.",
  readOnly: true,
  asCaller: true,
  inputSchema: {
    scope: z
      .enum(["private", "shared", "recent", "all"])
      .optional()
      .describe("private, shared, recent, or all. Defaults to recent."),
    workspace_id: z.string().uuid().optional(),
    folder_id: z
      .string()
      .uuid()
      .nullable()
      .optional()
      .describe("Omit for every folder; null for the workspace root."),
    limit: z.number().int().min(1).max(100).optional(),
  },
  run: async (args, ctx) => {
    const workspaceId = await ensureWorkspaceId(ctx, args.workspace_id);
    const scope = args.scope ?? "recent";
    let q = caller(ctx)
      .from("mod_notes_items")
      .select(
        "id, workspace_id, folder_id, created_by, title, content, icon, visibility, template_id, created_at, updated_at",
      )
      .eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false })
      .limit(args.limit ?? 50);
    if (scope === "private") {
      q = q.eq("visibility", "private").eq("created_by", ctx.userId);
    } else if (scope === "shared") {
      q = q.eq("visibility", "workspace");
    }
    if (args.folder_id !== undefined) {
      q =
        args.folder_id === null
          ? q.is("folder_id", null)
          : q.eq("folder_id", args.folder_id);
    }
    const { data, error } = await q;
    if (error) fail(error.message);
    return {
      scope,
      items: ((data ?? []) as NoteItemRow[]).map(noteSummary),
    };
  },
});

const fetchNote = defineNotesTool({
  name: "notes_fetch",
  title: "Fetch note",
  description:
    "Fetch one note by id, including its Plate document (Notion-style fetch).",
  readOnly: true,
  asCaller: true,
  inputSchema: { id: idSchema },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async ({ id }, ctx) => {
    const note = await loadNote(ctx, id);
    return {
      ...noteDetail(note),
      markdown: extractTextFromPlate(note.content),
    };
  },
});

const moveNote = defineNotesTool({
  name: "notes_move",
  title: "Move note",
  description:
    "Move a note into a folder, or to the workspace root when folder_id is null. " +
    "Notes cannot change workspace.",
  asCaller: true,
  idempotent: true,
  inputSchema: {
    id: idSchema,
    folder_id: z
      .string()
      .uuid()
      .nullable()
      .describe("Destination folder, or null for the workspace root."),
    workspace_id: z
      .string()
      .uuid()
      .optional()
      .describe("Must match the note's workspace if set."),
  },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async (args, ctx) => {
    const note = await loadNote(ctx, args.id);
    if (args.workspace_id && args.workspace_id !== note.workspace_id) {
      toolError(
        "Notes stay in their workspace.",
        "Pass folder_id to move within the workspace. Cross-workspace moves are not supported.",
      );
    }
    const { data, error } = await caller(ctx)
      .from("mod_notes_items")
      .update({ folder_id: args.folder_id })
      .eq("id", args.id)
      .select("*")
      .single();
    if (error) fail(error.message);
    return noteDetail(data as NoteItemRow);
  },
});

const duplicateNote = defineNotesTool({
  name: "notes_duplicate",
  title: "Duplicate note",
  description:
    "Copy a note into the same workspace. The copy is owned by the caller.",
  asCaller: true,
  inputSchema: {
    id: idSchema,
    title: z.string().trim().min(1).max(300).optional(),
    folder_id: z.string().uuid().nullable().optional(),
  },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async (args, ctx) => {
    const note = await loadNote(ctx, args.id);
    const { data, error } = await caller(ctx)
      .from("mod_notes_items")
      .insert({
        workspace_id: note.workspace_id,
        folder_id:
          args.folder_id === undefined ? note.folder_id : args.folder_id,
        created_by: ctx.userId,
        title: args.title ?? `${note.title} (copy)`,
        content: note.content as Json,
        icon: note.icon,
        visibility: note.visibility,
      })
      .select("*")
      .single();
    if (error) fail(error.message);
    return noteDetail(data as NoteItemRow);
  },
});

const folderCreate = defineNotesTool({
  name: "notes_folder_create",
  title: "Create folder",
  description: "Create a folder. parent_id null (or omitted) creates it at the root.",
  asCaller: true,
  inputSchema: {
    name: z.string().trim().min(1).max(200),
    workspace_id: z.string().uuid().optional(),
    parent_id: z.string().uuid().nullable().optional(),
  },
  run: async (args, ctx) => {
    const workspaceId = await ensureWorkspaceId(ctx, args.workspace_id);
    const { data, error } = await caller(ctx)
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

const folderRename = defineNotesTool({
  name: "notes_folder_rename",
  title: "Rename folder",
  description: "Rename a folder.",
  asCaller: true,
  idempotent: true,
  inputSchema: {
    id: idSchema,
    name: z.string().trim().min(1).max(200),
  },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async (args, ctx) => {
    const { data, error } = await caller(ctx)
      .from("mod_notes_folders")
      .update({ name: args.name })
      .eq("id", args.id)
      .select("*")
      .single();
    if (error) fail(error.message);
    if (!data) toolError(`No folder with id ${args.id}.`);
    assertWorkspaceAllowed(ctx.grant, data.workspace_id);
    return data;
  },
});

const folderDelete = defineNotesTool({
  name: "notes_folder_delete",
  title: "Delete folder",
  description:
    "Delete a folder. Nested folders are removed with it. Notes in the folder " +
    "move to the workspace root.",
  destructive: true,
  idempotent: true,
  asCaller: true,
  inputSchema: { id: idSchema },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async ({ id }, ctx) => {
    const sb = caller(ctx);
    const { data: folder, error: readErr } = await sb
      .from("mod_notes_folders")
      .select("id, workspace_id")
      .eq("id", id)
      .maybeSingle();
    if (readErr) fail(readErr.message);
    if (!folder) toolError(`No folder with id ${id}.`);
    assertWorkspaceAllowed(ctx.grant, folder.workspace_id);
    const { error } = await sb.from("mod_notes_folders").delete().eq("id", id);
    if (error) fail(error.message);
    return { deleted: true, id };
  },
});

const shareCreate = defineNotesTool({
  name: "notes_share_create",
  title: "Create share link",
  description:
    "Create a public view-only link. The raw token is returned once; only its " +
    "sha256 is stored. URL is /notes/share/<token>.",
  asCaller: true,
  inputSchema: {
    note_id: idSchema,
    expires_at: z.string().datetime().optional(),
  },
  auditRefs: (args) => ({ id: String(args.note_id) }),
  run: async (args, ctx) => {
    const note = await loadNote(ctx, args.note_id);
    if (!(await allowPublicShareLinks(ctx))) {
      toolError(
        "Public share links are disabled for this site.",
        "Ask an admin to enable Allow public share links under Modules → Notes.",
      );
    }
    const { token, tokenHash } = shareToken();
    const { data, error } = await caller(ctx)
      .from("mod_notes_share_links")
      .insert({
        note_id: note.id,
        workspace_id: note.workspace_id,
        token_hash: tokenHash,
        created_by: ctx.userId,
        expires_at: args.expires_at ?? null,
      })
      .select("id, note_id, created_at, expires_at")
      .single();
    if (error) fail(error.message);
    const url = `${ctx.origin.replace(/\/$/, "")}/notes/share/${token}`;
    return { ...data, url, token };
  },
});

const shareList = defineNotesTool({
  name: "notes_share_list",
  title: "List share links",
  description:
    "List share links for a note. Raw tokens are not stored and are not returned.",
  readOnly: true,
  asCaller: true,
  inputSchema: {
    note_id: idSchema,
    include_revoked: z.boolean().optional(),
  },
  auditRefs: (args) => ({ id: String(args.note_id) }),
  run: async (args, ctx) => {
    await loadNote(ctx, args.note_id);
    let q = caller(ctx)
      .from("mod_notes_share_links")
      .select("id, note_id, created_by, created_at, expires_at, revoked_at")
      .eq("note_id", args.note_id)
      .order("created_at", { ascending: false });
    if (!args.include_revoked) q = q.is("revoked_at", null);
    const { data, error } = await q;
    if (error) fail(error.message);
    return { items: data ?? [] };
  },
});

const shareRevoke = defineNotesTool({
  name: "notes_share_revoke",
  title: "Revoke share link",
  description: "Revoke a public share link by id. Idempotent.",
  asCaller: true,
  idempotent: true,
  inputSchema: { id: idSchema },
  auditRefs: (args) => ({ id: String(args.id) }),
  run: async ({ id }, ctx) => {
    const { data, error } = await caller(ctx)
      .from("mod_notes_share_links")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .select("id, note_id, revoked_at")
      .maybeSingle();
    if (error) fail(error.message);
    if (!data) toolError(`No share link with id ${id}.`);
    return { revoked: true, ...data };
  },
});

/* -------------------------------------------------------------------------- */

const tools: ModMcpTool[] = [
  whoami,
  listWorkspaces,
  listFolders,
  listNotes,
  searchNotes,
  fetchNote,
  getNote,
  createNote,
  updateNote,
  moveNote,
  duplicateNote,
  deleteNote,
  folderCreate,
  createFolder,
  folderRename,
  folderDelete,
  listTemplates,
  createTemplate,
  shareCreate,
  shareList,
  shareRevoke,
  shareNote,
  listComments,
  addComment,
];

export const mcp: ModMcpExtension = {
  partners: true,
  authorize,
  instructions:
    "Notes tools (notes_*) manage personal and workspace notes. Call " +
    "notes_whoami first, then notes_list (private, shared, or recent), " +
    "notes_search, and notes_fetch. Create and edit with notes_create / " +
    "notes_update; move, duplicate, and delete pages; manage folders; and " +
    "create public share links with notes_share_create (the token is returned " +
    "once). Partners only see their company workspace. Markdown content is " +
    "stored as simple Plate paragraphs.",
  tools,
};

export { NotesToolError };