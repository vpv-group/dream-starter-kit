import type { AttentionItem, ConnectionCategoryKey } from "@acme/mod-kit/admin";

import type { ConnectTarget } from "~/lib/mod/updates-core";

/**
 * /admin/connections (docs/CONNECTIONS.md): every connection the site can
 * have, its status and the one action that fixes it. Types and labels only;
 * safe for client components.
 */

/** The page's tabs, in order. `available`: connectors not installed yet. */
export type ConnectionCategory = ConnectionCategoryKey | "available";

export const CONNECTION_CATEGORIES: readonly ConnectionCategory[] = [
  "platform",
  "ai",
  "email",
  "storage",
  "security",
  "sign-in",
  "payments",
  "mobile",
  "integrations",
  "available",
];

export const CATEGORY_LABEL: Record<ConnectionCategory, string> = {
  platform: "Platform",
  ai: "AI",
  email: "Email",
  storage: "Storage",
  security: "Security",
  "sign-in": "Sign-In",
  payments: "Payments",
  mobile: "Mobile",
  integrations: "Integrations",
  available: "Available",
};

/**
 * - `unknown`: the check didn't answer in time or couldn't tell ("Not
 *   Checked"); never counted as missing.
 */
export type ConnectionStatus =
  | "connected"
  | "not-connected"
  | "error"
  | "disabled"
  | "not-installed"
  | "unknown";

export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connected: "Connected",
  "not-connected": "Not Connected",
  error: "Error",
  disabled: "Disabled",
  "not-installed": "Not Installed",
  unknown: "Not Checked",
};

/** Payload `Pill` style per status. */
export const STATUS_PILL_STYLE = {
  connected: "success",
  "not-connected": "light-gray",
  error: "error",
  disabled: "warning",
  "not-installed": "light-gray",
  unknown: "light",
} as const satisfies Record<ConnectionStatus, string>;

/** What the card's one button does. */
export type ConnectionAction =
  /** OAuth through the Dream registry (`returnTo` = this page). */
  | { type: "connect"; target: ConnectTarget }
  /** A page in /admin (admin-relative path). */
  | { type: "settings"; path: string }
  /** Environment variables to set (names only, never values). */
  | { type: "env"; vars: string[]; where: "vercel" | "env" }
  /** Install a connector module (the Modules page). */
  | { type: "install"; slug: string }
  /** Nothing to press: `text` says how it gets connected. */
  | { type: "none"; text: string };

/** A link under the card: an admin page (`/…`) or an outside one (`https://…`). */
export interface ConnectionLink {
  label: string;
  href: string;
}

/** What a status check reports. Never a secret value. */
export interface ConnectionState {
  status: ConnectionStatus;
  /** One short sentence: what's wrong, or what it's using (host, model, repo). */
  detail?: string;
  /** Who connected it, when the registry says. */
  connectedBy?: string | null;
  /** The owner someone connected it for. */
  onBehalfOf?: string | null;
  /** Replaces the entry's action (e.g. Connect only when the registry can). */
  action?: ConnectionAction;
  /**
   * Replaces the entry's `required` (e.g. Turnstile, with anonymous sign-in
   * on; Vercel, never required on a site hosted elsewhere).
   */
  required?: boolean;
}

/** One card on the page, as the server hands it to the browser. */
export interface ConnectionCard {
  /** Stable: the card's anchor (`#github`, `#chat-adapter-slack:workspace`). */
  id: string;
  name: string;
  category: ConnectionCategory;
  /** Required in this environment (resolved from `required`). */
  required: boolean;
  uses: string;
  status: ConnectionStatus;
  detail: string | null;
  connectedBy: string | null;
  onBehalfOf: string | null;
  action: ConnectionAction;
  links: ConnectionLink[];
  /** A URL explaining it. */
  docs: string | null;
  /** Send Test Email posts here (admin-only route), or null for no button. */
  testEmail: string | null;
  /** `kit`, or the module that brings it. */
  source: string;
}

export interface ConnectionsSummary {
  total: number;
  connected: number;
  /** Required and not connected (Not Checked doesn't count). */
  requiredMissing: number;
  errors: number;
}

/** Needs someone: an error, or required and not connected. */
export function needsAttention(card: ConnectionCard): boolean {
  if (card.status === "error") return true;
  return (
    card.required &&
    card.status !== "connected" &&
    card.status !== "unknown" &&
    card.status !== "disabled"
  );
}

export function summarize(cards: ConnectionCard[]): ConnectionsSummary {
  const counted = cards.filter((c) => c.category !== "available");
  return {
    total: counted.length,
    connected: counted.filter((c) => c.status === "connected").length,
    requiredMissing: counted.filter(
      (c) => c.status !== "error" && needsAttention(c),
    ).length,
    errors: counted.filter((c) => c.status === "error").length,
  };
}

/** "11 of 15 connected · 1 required missing · 2 errors". */
export function summaryLine(s: ConnectionsSummary): string {
  const parts = [`${s.connected} of ${s.total} connected`];
  if (s.requiredMissing > 0)
    parts.push(`${s.requiredMissing} required missing`);
  if (s.errors > 0) {
    parts.push(`${s.errors} ${s.errors === 1 ? "error" : "errors"}`);
  }
  return parts.join(" · ");
}

/** What `?github=<code>` means when GitHub sends the owner back. */
export const GITHUB_CONNECT_ERRORS: Record<string, string> = {
  no_repository: "Pick one repository when you install the app on GitHub.",
  too_many_repositories:
    "Install the app on just this app's repository, not all of them.",
  repo_mismatch:
    "That repository isn't the one this site was deployed from. Pick the right one.",
  invalid_state: "That link expired. Try connecting again.",
};

/**
 * The admin Home's alerts for connections: one per **required** connection
 * that is missing or broken, linking to its card. Critical in production,
 * a warning elsewhere. Optional connections never raise an alert.
 */
export function connectionAlerts(
  cards: ConnectionCard[],
  environment: string,
): AttentionItem[] {
  return cards
    .filter(
      (c) => c.required && c.category !== "available" && needsAttention(c),
    )
    .map((c) => ({
      id: `connection-${c.id}`,
      severity: environment === "production" ? "critical" : "warning",
      title:
        c.status === "error" ? `${c.name} isn't working` : `Connect ${c.name}`,
      description: c.detail ?? `Used for: ${c.uses}.`,
      href: `/connections#${c.id}`,
      actionLabel: c.status === "error" ? "Fix" : "Connect",
    }));
}
