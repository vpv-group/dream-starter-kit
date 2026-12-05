import { z } from "zod";

export const noteFontSchema = z.enum(["default", "serif", "mono"]);
export type NoteFont = z.infer<typeof noteFontSchema>;

export const noteAppearanceSchema = z.object({
  font: noteFontSchema.default("default"),
  smallText: z.boolean().default(false),
  fullWidth: z.boolean().default(false),
  showToc: z.boolean().default(true),
});

export type NoteAppearance = z.infer<typeof noteAppearanceSchema>;

export const DEFAULT_NOTE_APPEARANCE: NoteAppearance = {
  font: "default",
  smallText: false,
  fullWidth: false,
  showToc: true,
};

export function parseNoteAppearance(raw: unknown): NoteAppearance {
  const parsed = noteAppearanceSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { ...DEFAULT_NOTE_APPEARANCE };
}
