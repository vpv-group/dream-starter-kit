import { z } from "zod";

/**
 * Client-side validation, mirroring the database's own checks (the database
 * remains the authority). Shared by web and native.
 */

/** New ticket (ported from one-portal's ticket form schema). */
export const newTicketSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(3, "Give your ticket a subject (at least 3 characters)")
    .max(255, "Keep the subject under 255 characters"),
  description: z
    .string()
    .trim()
    .max(32000, "The description is too long")
    .optional()
    .or(z.literal("")),
  type: z.string().optional().or(z.literal("")),
  priority: z.string().optional().or(z.literal("")),
  labels: z.array(z.string()).default([]),
});
export type NewTicketInput = z.input<typeof newTicketSchema>;

export const replySchema = z
  .string()
  .trim()
  .min(1, "Write a reply")
  .max(4000, "Replies are limited to 4,000 characters");

export const messageSchema = z
  .string()
  .trim()
  .min(1, "Write a message")
  .max(8000, "Messages are limited to 8,000 characters");

export const newThreadSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(1, "Add a subject")
    .max(200, "Keep the subject under 200 characters"),
  body: messageSchema,
  accountId: z.string().uuid().nullable().optional(),
});
export type NewThreadInput = z.input<typeof newThreadSchema>;

export const acceptQuoteSchema = z.object({
  name: z.string().trim().min(2, "Type your full name to accept"),
});

export const quoteLineSchema = z.object({
  description: z.string().trim().min(1, "Describe the line").max(500),
  quantity: z.coerce.number().positive("Quantity must be more than 0"),
  unit_price: z.coerce.number().min(0, "Price can't be negative"),
});
export type QuoteLineInput = z.input<typeof quoteLineSchema>;

export const quoteSchema = z.object({
  title: z.string().trim().min(1, "Add a title").max(200),
  contact_id: z.string().uuid("Choose a contact"),
  opportunity_id: z.string().uuid().nullable().optional(),
  valid_until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date")
    .nullable()
    .optional(),
  discount: z.coerce.number().min(0).default(0),
  tax_rate: z.coerce.number().min(0).max(100).default(0),
  notes: z.string().max(5000).nullable().optional(),
  terms: z.string().max(10000).nullable().optional(),
});
export type QuoteInput = z.input<typeof quoteSchema>;

/** Attachments: what the upload route accepts (also checked server-side). */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const ATTACHMENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/zip",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export function attachmentProblem(file: {
  size: number;
  type: string;
}): string | null {
  if (file.size <= 0) return "The file is empty.";
  if (file.size > MAX_ATTACHMENT_BYTES) return "Files are limited to 25 MB.";
  if (!(ATTACHMENT_TYPES as readonly string[]).includes(file.type))
    return "That file type isn't supported.";
  return null;
}
