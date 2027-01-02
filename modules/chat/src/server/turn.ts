import "server-only";

import { z } from "zod/v4";

import type { ModRouteContext } from "@acme/mod-kit/server";

import type { ChatMessage } from "../vendor/lib/types";
import { saveMessages, updateMessage } from "../vendor/lib/db/queries";

/**
 * Shared by the chat's `/stream` and the admin assistant's `/assistant`:
 * the request body, merging tool approvals into the saved thread, and
 * saving a finished turn.
 */

/** Upstream vercel/ai-chatbot request body (see VENDOR.md). `channel` feeds
 * the prompt composer; `selectedVisibilityType` is accepted but ignored
 * (chats are private this phase). */
const textPartSchema = z.object({
  type: z.literal("text"),
  text: z.string().min(1).max(8000),
});
const filePartSchema = z.object({
  type: z.literal("file"),
  mediaType: z.enum(["image/jpeg", "image/png"]),
  name: z.string().min(1).max(100),
  url: z.string().url(),
});
const userMessageSchema = z.object({
  id: z.uuid(),
  role: z.literal("user"),
  parts: z.array(z.union([textPartSchema, filePartSchema])),
});
export const streamBodySchema = z.object({
  id: z.uuid(),
  message: userMessageSchema.optional(),
  messages: z
    .array(
      z.object({
        id: z.string(),
        role: z.enum(["user", "assistant"]),
        parts: z.array(z.record(z.string(), z.unknown())),
      }),
    )
    .optional(),
  selectedChatModel: z.string().optional(),
  selectedVisibilityType: z.string().optional(),
  channel: z.string().optional(),
  /**
   * The module a new chat started in, kept as its thread's channel. The
   * lists show that module's icon for it (`sourceSlot`).
   */
  source: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,39}$/)
    .optional(),
  /** The answer is read in a small space, so ask for a short one. */
  compact: z.boolean().optional(),
});
export type StreamBody = z.infer<typeof streamBodySchema>;

/**
 * A tool-approval round trip: the client sends the whole thread back with
 * the person's answers. Only their answers (`approval-responded` /
 * `output-denied` parts) are taken from it; everything else comes from the
 * saved thread.
 */
export function mergeApprovals(
  saved: ChatMessage[],
  sent: NonNullable<StreamBody["messages"]>,
): ChatMessage[] {
  const answers = new Map(
    sent.flatMap((m) =>
      m.parts
        .filter(
          (p) =>
            p.state === "approval-responded" || p.state === "output-denied",
        )
        .map(
          (p) =>
            [typeof p.toolCallId === "string" ? p.toolCallId : "", p] as const,
        ),
    ),
  );
  return saved.map((msg) => ({
    ...msg,
    parts: msg.parts.map((part) => {
      if ("toolCallId" in part && answers.has(String(part.toolCallId))) {
        return { ...part, ...answers.get(String(part.toolCallId)) };
      }
      return part;
    }),
  }));
}

/** Save a finished turn: update the messages an approval resumed, add the rest. */
export async function saveFinishedTurn(
  db: ModRouteContext["supabase"],
  opts: {
    chatId: string;
    finished: ChatMessage[];
    /** The thread before this turn, on an approval round trip. */
    resumed: ChatMessage[] | null;
  },
): Promise<void> {
  const { chatId, finished, resumed } = opts;
  if (resumed) {
    for (const msg of finished) {
      if (resumed.some((m) => m.id === msg.id)) {
        await updateMessage(db, { id: msg.id, parts: msg.parts });
      } else {
        await saveMessages(db, {
          messages: [
            {
              id: msg.id,
              role: msg.role,
              parts: msg.parts,
              createdAt: new Date(),
              attachments: [],
              chatId,
            },
          ],
        });
      }
    }
    return;
  }
  if (finished.length === 0) return;
  await saveMessages(db, {
    messages: finished.map((msg) => ({
      id: msg.id,
      role: msg.role,
      parts: msg.parts,
      createdAt: new Date(),
      attachments: [],
      chatId,
    })),
  });
}
