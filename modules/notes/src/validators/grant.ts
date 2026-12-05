import { z } from "zod";

export const grantRoleSchema = z.enum(["view", "comment", "edit", "full"]);
export type GrantRole = z.infer<typeof grantRoleSchema>;

export const grantSchema = z.object({
  id: z.string().uuid(),
  note_id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  user_id: z.string().uuid(),
  role: grantRoleSchema,
  invited_by: z.string().uuid().nullable().optional(),
  created_at: z.string(),
});

export type NoteGrant = z.infer<typeof grantSchema>;

export const shareNoteInputSchema = z.object({
  noteId: z.string().uuid(),
  workspaceId: z.string().uuid(),
  email: z.string().trim().email().max(320),
  role: grantRoleSchema.default("edit"),
  grantId: z.string().uuid().optional(),
});

export type ShareNoteInput = z.infer<typeof shareNoteInputSchema>;
