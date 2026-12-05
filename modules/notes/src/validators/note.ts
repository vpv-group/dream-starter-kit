import { z } from "zod";

import { DEFAULT_NOTE_APPEARANCE, noteAppearanceSchema } from "./appearance";

export {
  DEFAULT_NOTE_APPEARANCE,
  noteAppearanceSchema,
  noteFontSchema,
  parseNoteAppearance,
  type NoteAppearance,
  type NoteFont,
} from "./appearance";

/** Plate/Slate JSON document (array of element nodes). */
export const plateValueSchema = z.array(z.record(z.string(), z.unknown()));

export const noteVisibilitySchema = z.enum(["private", "workspace"]);
export type NoteVisibility = z.infer<typeof noteVisibilitySchema>;

export const noteNotifyLevelSchema = z.enum([
  "all",
  "mentions",
  "important",
  "none",
]);
export type NoteNotifyLevel = z.infer<typeof noteNotifyLevelSchema>;

export const noteStatusSchema = z.enum([
  "no_status",
  "not_started",
  "in_progress",
  "done",
  "canceled",
]);
export type NoteStatus = z.infer<typeof noteStatusSchema>;

export const notePrioritySchema = z.enum([
  "none",
  "low",
  "medium",
  "high",
  "urgent",
]);
export type NotePriority = z.infer<typeof notePrioritySchema>;

export const noteSchema = z.object({
  id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  folder_id: z.string().uuid().nullable(),
  created_by: z.string().uuid(),
  title: z.string().trim().min(1).max(300),
  content: plateValueSchema,
  icon: z.string().max(32).nullable().optional(),
  cover_url: z.string().nullable().optional(),
  place: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  link_url: z.string().nullable().optional(),
  locked_by: z.string().uuid().nullable().optional(),
  locked_at: z.string().nullable().optional(),
  visibility: noteVisibilitySchema,
  notify_level: noteNotifyLevelSchema.optional(),
  status: noteStatusSchema.optional(),
  priority: notePrioritySchema.optional(),
  due_at: z.string().nullable().optional(),
  start_at: z.string().nullable().optional(),
  template_id: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  updated_by: z.string().uuid().nullable().optional(),
  appearance: noteAppearanceSchema.optional().default(DEFAULT_NOTE_APPEARANCE),
});

export type Note = z.infer<typeof noteSchema>;

export const createNoteInputSchema = z.object({
  workspaceId: z.string().uuid(),
  title: z.string().trim().min(1).max(300).optional(),
  folderId: z.string().uuid().nullable().optional(),
  content: plateValueSchema.optional(),
  visibility: noteVisibilitySchema.optional(),
  templateId: z.string().uuid().nullable().optional(),
  icon: z.string().max(32).nullable().optional(),
  coverUrl: z.string().nullable().optional(),
  place: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  linkUrl: z.string().nullable().optional(),
  status: noteStatusSchema.optional(),
  priority: notePrioritySchema.optional(),
  dueAt: z.string().nullable().optional(),
  startAt: z.string().nullable().optional(),
});

export type CreateNoteInput = z.infer<typeof createNoteInputSchema>;

/** Turn plain text / markdown into a minimal Plate value (one paragraph per line). */
export function textToPlateValue(text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines.length === 0 || (lines.length === 1 && lines[0] === "")) {
    return [{ type: "p", children: [{ text: "" }] }];
  }
  return lines.map((line) => ({
    type: "p",
    children: [{ text: line }],
  }));
}
