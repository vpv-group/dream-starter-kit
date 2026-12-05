import { z } from "zod";

import { plateValueSchema } from "./note";

export const discussionSchema = z.object({
  id: z.string().uuid(),
  note_id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  document_content: z.string().nullable().optional(),
  is_resolved: z.boolean(),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Discussion = z.infer<typeof discussionSchema>;

/** emoji → profile ids */
export const commentReactionsSchema = z.record(
  z.string(),
  z.array(z.string().uuid()),
);

export const commentSchema = z.object({
  id: z.string().uuid(),
  discussion_id: z.string().uuid(),
  note_id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  parent_id: z.string().uuid().nullable().optional(),
  created_by: z.string().uuid(),
  content_rich: plateValueSchema,
  body: z.string().nullable().optional(),
  reactions: commentReactionsSchema.optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Comment = z.infer<typeof commentSchema>;

export const createCommentInputSchema = z.object({
  noteId: z.string().uuid(),
  workspaceId: z.string().uuid(),
  discussionId: z.string().uuid().optional(),
  parentId: z.string().uuid().nullable().optional(),
  contentRich: plateValueSchema,
  body: z.string().trim().max(2000).optional(),
  documentContent: z.string().trim().max(500).optional(),
  /** Optional client-generated ids so push notify can run before insert. */
  commentId: z.string().uuid().optional(),
  discussionIdClient: z.string().uuid().optional(),
});

export type CreateCommentInput = z.infer<typeof createCommentInputSchema>;
