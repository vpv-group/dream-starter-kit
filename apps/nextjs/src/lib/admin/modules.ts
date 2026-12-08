/**
 * How modules and connectors are named and described in /admin
 * (docs/design/admin-navigation/PLAN.md §20–§21). Pure.
 */

/** A connector's display name: "Stripe" → "Stripe Connector". */
export function connectorLabel(name: string): string {
  return `${name.replace(/\s+(adapter|connector)$/i, "")} Connector`;
}

/** Where a module's pages live in /admin. */
export const modulePath = (slug: string): string => `/modules/${slug}`;
export const moduleSettingsPath = (slug: string): string =>
  `/module-settings/${slug}`;

export type ConnectionStatus = "connected" | "not-connected" | "error";

export const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  connected: "Connected",
  "not-connected": "Not Connected",
  error: "Error",
};

/** Payload `Pill` style per connection status. */
export const CONNECTION_PILL_STYLE = {
  connected: "success",
  "not-connected": "light-gray",
  error: "error",
} as const;

/** "1 alert", "3 alerts", or nothing at zero. */
export function alertsLabel(count: number): string | null {
  if (count <= 0) return null;
  return `${count} ${count === 1 ? "alert" : "alerts"}`;
}

/** The modules a connector serves, for a sentence: "Billing", "Projects and AI Chat". */
export function namesList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
