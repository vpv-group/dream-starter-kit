import { z } from "zod/v4";

/**
 * Channels a reminder can be scheduled on. `email` is still allowed by the
 * table (older rows) but nothing delivers it, so it isn't offered.
 */
export const REMINDER_CHANNELS = ["push"] as const;
export type ReminderChannel = (typeof REMINDER_CHANNELS)[number];

export const createReminderSchema = z.object({
  /** ISO timestamp (e.g. from a datetime-local input, converted to ISO). */
  dueAt: z.string().min(1, "Pick a date and time"),
  channel: z.enum(REMINDER_CHANNELS),
  /** Optional notification text; blank keeps the generic wording. */
  title: z.string().trim().max(120, "At most 120 characters").optional(),
  body: z.string().trim().max(500, "At most 500 characters").optional(),
});
export type CreateReminderInput = z.infer<typeof createReminderSchema>;
