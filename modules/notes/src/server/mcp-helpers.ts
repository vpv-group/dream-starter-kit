import type { Json } from "@acme/api";
import type { ModMcpContext } from "@acme/mod-kit/server";
import { escapeLike, toolError } from "@acme/mod-kit/mcp";

import { textToPlateValue } from "../validators/note";

export type NotesMcpGrant =
  | { kind: "staff" }
  | { kind: "partner"; workspaceIds: string[] };

export type NoteDiscussion = {
  id: string;
  comments: NoteComment[];
  createdAt: string;
  isResolved: boolean;
  userId: string;
  documentContent?: string;
};

export type NoteComment = {
  id: string;
  discussionId: string;
  userId: string;
  body: string;
  createdAt: string;
  isEdited?: boolean;
};

export type NoteItemRow = {
  id: string;
  workspace_id: string;
  folder_id: string | null;
  created_by: string;
  title: string;
  content: unknown;
  icon: string | null;
  visibility: "private" | "workspace";
  template_id: string | null;
  discussions?: unknown;
  created_at: string;
  updated_at: string;
};

const uuidRe =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertUuid(id: string, what: string): void {
  if (!uuidRe.test(id)) {
    toolError(`${what} must be a UUID.`, `Got "${id}".`);
  }
}

export function caller(ctx: ModMcpContext) {
  if (!ctx.callerAvailable) {
    toolError(
      "This site cannot act as the signed-in user over Supabase.",
      "Set SUPABASE_JWT_SECRET so Notes MCP tools can use RLS as the caller.",
    );
  }
  return ctx.asCaller();
}

export function assertWorkspaceAllowed(
  grant: unknown,
  workspaceId: string,
): void {
  if (
    !grant ||
    typeof grant !== "object" ||
    !("kind" in grant) ||
    (grant as NotesMcpGrant).kind !== "partner"
  ) {
    return;
  }
  const scoped = grant as Extract<NotesMcpGrant, { kind: "partner" }>;
  if (!scoped.workspaceIds.includes(workspaceId)) {
    toolError(
      "That workspace is outside your partner account.",
      "Use notes_search or notes_list_folders only within your assigned company workspace.",
    );
  }
}

/** Recursively pull plain text from Plate/Slate JSON for search. */
export function extractTextFromPlate(nodes: unknown, maxLen = 8_000): string {
  const parts: string[] = [];
  const walk = (node: unknown) => {
    if (parts.join("").length >= maxLen) return;
    if (node == null) return;
    if (typeof node === "string") {
      parts.push(node);
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    if (typeof node === "object") {
      const rec = node as Record<string, unknown>;
      if (typeof rec.text === "string") parts.push(rec.text);
      if (rec.children !== undefined) walk(rec.children);
    }
  };
  walk(nodes);
  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export function parseDiscussions(raw: unknown): NoteDiscussion[] {
  if (!Array.isArray(raw)) return [];
  const out: NoteDiscussion[] = [];
  for (const d of raw) {
    if (!d || typeof d !== "object") continue;
    const rec = d as Record<string, unknown>;
    const id = rec.id;
    if (typeof id !== "string") continue;
    const comments: NoteComment[] = [];
    if (Array.isArray(rec.comments)) {
      for (const c of rec.comments) {
        if (!c || typeof c !== "object") continue;
        const cr = c as Record<string, unknown>;
        if (
          typeof cr.id === "string" &&
          typeof cr.discussionId === "string" &&
          typeof cr.userId === "string" &&
          typeof cr.body === "string"
        ) {
          comments.push({
            id: cr.id,
            discussionId: cr.discussionId,
            userId: cr.userId,
            body: cr.body,
            createdAt:
              typeof cr.createdAt === "string"
                ? cr.createdAt
                : new Date().toISOString(),
            isEdited: cr.isEdited === true,
          });
        }
      }
    }
    out.push({
      id,
      comments,
      createdAt:
        typeof rec.createdAt === "string"
          ? rec.createdAt
          : new Date().toISOString(),
      isResolved: rec.isResolved === true,
      userId: typeof rec.userId === "string" ? rec.userId : "",
      documentContent:
        typeof rec.documentContent === "string"
          ? rec.documentContent
          : undefined,
    });
  }
  return out;
}

export function noteSummary(row: NoteItemRow) {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    folder_id: row.folder_id,
    title: row.title,
    icon: row.icon,
    visibility: row.visibility,
    created_by: row.created_by,
    updated_at: row.updated_at,
    snippet: extractTextFromPlate(row.content, 200),
  };
}

export function noteDetail(row: NoteItemRow) {
  return {
    ...noteSummary(row),
    content: row.content,
    template_id: row.template_id,
    created_at: row.created_at,
  };
}

export function parseContentInput(input: {
  contentMarkdown?: string;
  contentJson?: unknown;
}): Json {
  if (input.contentJson !== undefined) return input.contentJson as Json;
  if (input.contentMarkdown !== undefined) {
    return textToPlateValue(input.contentMarkdown) as Json;
  }
  return [{ type: "p", children: [{ text: "" }] }];
}

export function ilikePattern(query: string): string {
  return `%${escapeLike(query.trim())}%`;
}

export function newId(): string {
  return crypto.randomUUID();
}