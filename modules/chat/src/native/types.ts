import type { UIMessage } from "ai";

/** "Waiting..." and "Thinking...", which the server sends before an answer. */
export interface WaitingStatus {
  phase: string;
  message: string;
}

/**
 * The web's message, loosely typed: its own type is built from the server's
 * tools, and importing it would pull web code into the app's typecheck.
 * `messageItems` reads the parts.
 */
export type ChatMessage = UIMessage<
  { createdAt: string },
  {
    "waiting-status": WaitingStatus;
    "chat-title": string;
    finish: null;
    suggestion: unknown;
    clear: null;
  }
>;
