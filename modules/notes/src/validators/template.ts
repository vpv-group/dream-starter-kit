import { z } from "zod";

import { plateValueSchema } from "./note";

export const noteTemplateSchema = z.object({
  id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  icon: z.string().max(32).nullable().optional(),
  content: plateValueSchema,
  position: z.number().int(),
  is_default: z.boolean(),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type NoteTemplate = z.infer<typeof noteTemplateSchema>;

export const createTemplateInputSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  icon: z.string().max(32).nullable().optional(),
  content: plateValueSchema.optional(),
  isDefault: z.boolean().optional(),
});

export type CreateTemplateInput = z.infer<typeof createTemplateInputSchema>;
