/**
 * Reads what the chat's routes answer when they turn a request away. Pure,
 * so it is unit-tested.
 */
import type { ChatPaywallNotice } from "./hooks/use-chat";

export class ChatRequestError extends Error {
  /** Set when the member is out of messages, or needs a plan. */
  readonly paywall: ChatPaywallNotice | null;

  constructor(message: string, paywall: ChatPaywallNotice | null = null) {
    super(message);
    this.name = "ChatRequestError";
    this.paywall = paywall;
  }
}

export const OFFLINE_MESSAGE =
  "That didn't go through. Check your connection and try again.";
const TOO_MANY = "That's a lot of messages at once. Wait a minute, then retry.";

interface ErrorBody {
  code?: string;
  error?: string;
  message?: string;
  cause?: string;
  paywall?: ChatPaywallNotice | null;
}

export function requestError(status: number, body: unknown): ChatRequestError {
  const b = (typeof body === "object" ? body : null) as ErrorBody | null;
  if (status === 402 && b?.paywall) {
    return new ChatRequestError(b.paywall.message, {
      ...b.paywall,
      blocked: true,
    });
  }
  return new ChatRequestError(
    b?.message ??
      b?.error ??
      (status === 429 ? TOO_MANY : "Something went wrong. Please try again."),
  );
}

/**
 * The words to show for a failed turn: the server's own when it gave some.
 * Anything else is the phone's network layer, whose words help nobody.
 */
export function failureText(error: unknown): string {
  if (error instanceof ChatRequestError) return error.message;
  const text = error instanceof Error ? error.message : "";
  return /network|fetch|connection|timed? ?out|offline|abort|socket/i.test(
    text,
  ) || !text
    ? OFFLINE_MESSAGE
    : text;
}
