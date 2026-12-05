import { z } from "zod";

/** A public view link. The raw token is never stored and is optional here. */
export const shareLinkSchema = z.object({
  id: z.string().uuid(),
  note_id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  created_by: z.string().uuid(),
  created_at: z.string(),
  expires_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
  token: z.string().min(16).optional(),
  url: z.string().url().optional(),
});

export type ShareLink = z.infer<typeof shareLinkSchema>;

export const createShareLinkInputSchema = z.object({
  noteId: z.string().uuid(),
  workspaceId: z.string().uuid(),
  origin: z.string().url(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export type CreateShareLinkInput = z.infer<typeof createShareLinkInputSchema>;
