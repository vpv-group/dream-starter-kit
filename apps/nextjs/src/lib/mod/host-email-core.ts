import type {
  ModHostEmail,
  ModHostEmailMessage,
  ModHostEmailResult,
} from "@acme/mod-kit/server";
import { slidingWindow } from "@acme/config";

/**
 * `ctx.host.email` (docs/MODULES.md → Host services): modules send
 * transactional email with their own templates through the app's SMTP
 * sender. Pure: the sender, the clock and the log are injected
 * (host-email.ts wires the real ones), so it unit-tests with a fake
 * transport.
 */

/** Each module's budget, per server instance. */
export const MOD_EMAIL_RATE_LIMIT = { limit: 50, windowMs: 10 * 60_000 };

const MAX_SUBJECT = 200;
const MAX_TEXT = 100_000;
const MAX_HTML = 200_000;

/** One address: no lists, no display names, no line breaks. */
const ADDRESS_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/** `a***@example.com`: enough to follow a send in the log. */
export function maskAddress(address: string): string {
  const at = address.lastIndexOf("@");
  if (at < 1) return "***";
  return `${address[0]}***${address.slice(at)}`;
}

/** Why a message can't be sent as it is, or null. */
export function invalidMessage(message: ModHostEmailMessage): string | null {
  const to = typeof message.to === "string" ? message.to.trim() : "";
  if (!ADDRESS_RE.test(to)) return "`to` must be one email address";
  const subject =
    typeof message.subject === "string" ? message.subject.trim() : "";
  if (!subject) return "`subject` is empty";
  if (/[\r\n]/.test(subject)) return "`subject` must be one line";
  if (subject.length > MAX_SUBJECT) return "`subject` is too long";
  if (typeof message.text !== "string" || !message.text.trim()) {
    return "`text` is empty";
  }
  if (message.text.length > MAX_TEXT) return "`text` is too long";
  if (message.html !== undefined) {
    if (typeof message.html !== "string") return "`html` must be a string";
    if (message.html.length > MAX_HTML) return "`html` is too long";
  }
  return null;
}

/** An SMTP error's code (`EENVELOPE`, `550`), never its message. */
function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const e = error as { code?: unknown; responseCode?: unknown };
  const parts = [e.code, e.responseCode].filter(
    (v) => typeof v === "string" || typeof v === "number",
  );
  return parts.length ? parts.join(" ") : undefined;
}

export interface HostEmailDeps {
  /** Whether the app has an SMTP server (SMTP_HOST set). */
  configured: () => boolean;
  /** The app's sender (Payload's `sendEmail`). Throws when refused. */
  send: (message: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }) => Promise<unknown>;
  log: (level: "info" | "warn", line: string) => void;
  now?: () => number;
  /** Each module's send times; shared across calls (one map per instance). */
  hits: Map<string, number[]>;
  rateLimit?: { limit: number; windowMs: number };
}

/** The email service for one module's route call. */
export function createHostEmail(
  module: string,
  deps: HostEmailDeps,
): ModHostEmail {
  const { limit, windowMs } = deps.rateLimit ?? MOD_EMAIL_RATE_LIMIT;
  const result = (
    to: string,
    outcome: ModHostEmailResult,
    detail?: string,
  ): ModHostEmailResult => {
    const what = outcome.sent ? "sent" : `not sent (${outcome.reason})`;
    deps.log(
      outcome.sent ? "info" : "warn",
      `[mod-email] ${module}: ${what} to ${maskAddress(to)}${detail ? `: ${detail}` : ""}`,
    );
    return outcome;
  };
  return {
    async send(message) {
      const to = typeof message.to === "string" ? message.to.trim() : "";
      const invalid = invalidMessage(message);
      if (invalid) {
        return result(to, { sent: false, reason: "invalid" }, invalid);
      }
      if (!deps.configured()) {
        return result(to, { sent: false, reason: "not_configured" });
      }
      const { allowed, hits } = slidingWindow(
        deps.hits.get(module) ?? [],
        (deps.now ?? Date.now)(),
        windowMs,
        limit,
      );
      deps.hits.set(module, hits);
      if (!allowed) {
        return result(to, { sent: false, reason: "rate_limited" });
      }
      try {
        await deps.send({
          to,
          subject: message.subject.trim(),
          text: message.text,
          ...(message.html !== undefined ? { html: message.html } : {}),
        });
      } catch (error) {
        // The code only: a server's message can quote the address.
        return result(to, { sent: false, reason: "failed" }, errorCode(error));
      }
      return result(to, { sent: true });
    },
  };
}
