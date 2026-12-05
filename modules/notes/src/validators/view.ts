import { z } from "zod";

export const noteViewLayoutSchema = z.enum([
  "table",
  "board",
  "timeline",
  "calendar",
  "list",
  "gallery",
  "chart",
  "feed",
  "dashboard",
]);
export type NoteViewLayout = z.infer<typeof noteViewLayoutSchema>;

export const openInSchema = z.enum(["side_peek", "full_page"]);
export type OpenIn = z.infer<typeof openInSchema>;

export const datePropertySchema = z.enum(["due_at", "start_at", "created_at"]);
export type DateProperty = z.infer<typeof datePropertySchema>;

export const chartTypeSchema = z.enum(["bar", "pie"]);
export type ChartType = z.infer<typeof chartTypeSchema>;

export const viewConfigSchema = z
  .object({
    showPageIcon: z.boolean().optional(),
    showTimelineBy: datePropertySchema.optional(),
    separateStartEndDates: z.boolean().optional(),
    showTable: z.boolean().optional(),
    openIn: openInSchema.optional(),
    chartType: chartTypeSchema.optional(),
  })
  .passthrough();

export type ViewConfig = z.infer<typeof viewConfigSchema>;

export const noteViewSchema = z.object({
  id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  icon: z.string().max(32).nullable().optional(),
  layout: noteViewLayoutSchema,
  config: viewConfigSchema,
  position: z.number().int(),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type NoteView = z.infer<typeof noteViewSchema>;

export const createNoteViewInputSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  icon: z.string().max(32).nullable().optional(),
  layout: noteViewLayoutSchema,
  config: viewConfigSchema.optional(),
  position: z.number().int().optional(),
});

export type CreateNoteViewInput = z.infer<typeof createNoteViewInputSchema>;

/**
 * Layouts with Notion HTML archives
 * (List, Feed, Timeline, Calendar, Gallery, Table).
 * Board / Chart / Dashboard stay in the schema for forward-compat only.
 */
export const ARCHIVED_VIEW_LAYOUTS = [
  "list",
  "feed",
  "timeline",
  "calendar",
  "gallery",
  "table",
] as const satisfies readonly NoteViewLayout[];

export const DEFAULT_SEED_VIEWS: Pick<
  NoteView,
  "name" | "icon" | "layout" | "config" | "position"
>[] = [
  {
    name: "List",
    icon: "list",
    layout: "list",
    config: { showPageIcon: true },
    position: 0,
  },
  { name: "Feed", icon: "feed", layout: "feed", config: {}, position: 1 },
  {
    name: "Timeline",
    icon: "timeline",
    layout: "timeline",
    config: { showTimelineBy: "due_at" },
    position: 2,
  },
  {
    name: "Calendar",
    icon: "calendar",
    layout: "calendar",
    config: { showTimelineBy: "due_at", showPageIcon: true },
    position: 3,
  },
  {
    name: "Gallery",
    icon: "gallery",
    layout: "gallery",
    config: { showPageIcon: true },
    position: 4,
  },
  {
    name: "Table",
    icon: "table",
    layout: "table",
    config: { showPageIcon: true },
    position: 5,
  },
];

export const DEFAULT_LIST_VIEW = DEFAULT_SEED_VIEWS[0] ?? {
  name: "List",
  icon: "list",
  layout: "list",
  config: { showPageIcon: true },
  position: 0,
};
