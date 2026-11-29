"use client";

// KIT ADDITION (see VENDOR.md): the chat paywall (Modules → AI Chat →
// Paywall). GET /config carries the member's status; this shows how many free
// messages are left, or — once they're blocked — the paywall message and the
// upgrade button in place of the composer.
import useSWR from "swr";

import { API_BASE } from "../../lib/constants";
import { Button } from "../ui/button";

export interface PaywallStatus {
  blocked: boolean;
  reason: "hard" | "metered" | null;
  remaining: number | null;
  isPremium: boolean;
  limit: number | null;
  periodLabel: string | null;
  message: string;
  cta: { label: string; url: string };
}

export interface ChatConfig {
  transcriptionEnabled?: boolean;
  paywall?: PaywallStatus | null;
}

export const CHAT_CONFIG_KEY = `${API_BASE}/config`;

export function useChatConfig() {
  return useSWR<ChatConfig>(
    CHAT_CONFIG_KEY,
    (url: string) => fetch(url).then((r) => r.json() as Promise<ChatConfig>),
    { revalidateOnFocus: false, dedupingInterval: 3_600_000 },
  );
}

function trackClick(source: string) {
  // keepalive: the page is about to navigate.
  void fetch(`${API_BASE}/paywall/click`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source }),
    keepalive: true,
  }).catch(() => undefined);
}

/** The card shown instead of the composer while the member is blocked. */
export function PaywallCard({ status }: { status: PaywallStatus }) {
  return (
    <div
      className="border-border/50 bg-card/70 flex flex-col items-start gap-3 rounded-2xl border p-4 shadow-[var(--shadow-composer)]"
      data-testid="chat-paywall"
    >
      <p className="text-foreground text-sm">{status.message}</p>
      <Button asChild size="sm">
        <a
          data-testid="chat-paywall-cta"
          href={status.cta.url}
          onClick={() => trackClick(`blocked_${status.reason ?? "unknown"}`)}
        >
          {status.cta.label}
        </a>
      </Button>
    </div>
  );
}

/** "3 free messages left this month · Upgrade" under the composer. */
export function FreeMessagesNote({ status }: { status: PaywallStatus }) {
  if (status.isPremium || status.remaining === null) return null;
  const n = status.remaining;
  return (
    <p
      className="text-muted-foreground -mt-2 px-1 text-[12px]"
      data-testid="chat-free-messages"
    >
      {n} free {n === 1 ? "message" : "messages"} left
      {status.periodLabel ? ` ${status.periodLabel}` : ""} ·{" "}
      <a
        className="text-foreground underline-offset-2 hover:underline"
        href={status.cta.url}
        onClick={() => trackClick("meter_note")}
      >
        {status.cta.label}
      </a>
    </p>
  );
}

/** Parses the stream route's 402 body out of a useChat error. */
export function parsePaywallError(error: Error): PaywallStatus | null {
  try {
    const body = JSON.parse(error.message) as {
      code?: string;
      paywall?: PaywallStatus;
    };
    return body.code === "payment_required:chat" && body.paywall
      ? body.paywall
      : null;
  } catch {
    return null;
  }
}
