import { z } from "zod";

export const folderSchema = z.object({
  id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  parent_id: z.string().uuid().nullable(),
  name: z.string().trim().min(1).max(200),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Folder = z.infer<typeof folderSchema>;

export const createFolderInputSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  parentId: z.string().uuid().nullable().optional(),
});

export type CreateFolderInput = z.infer<typeof createFolderInputSchema>;

export const renameFolderInputSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
});

export type RenameFolderInput = z.infer<typeof renameFolderInputSchema>;
