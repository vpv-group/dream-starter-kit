import type { AttentionItem, AttentionSeverity } from "@acme/mod-kit/admin";

/**
 * Alerts as data: what Home's Needs Attention, the Alerts bell and the Alerts
 * page show (docs/design/admin-navigation/PLAN.md §18.3, §19). Pure: the
 * providers and the per-user state are gathered in attention-server.ts.
 */

/** An alert, tagged with where it came from. */
export interface Alert extends AttentionItem {
  /** `<source>:<id>`, e.g. `billing:past-due`. The key it's snoozed by. */
  key: string;
  /** `core`, or the module's slug. */
  source: string;
  /** "Core", or the module's name. Alerts are grouped by it. */
  sourceLabel: string;
}

/** Snoozed alerts: key → ISO time it comes back. Kept in the user's preferences. */
export type SnoozeState = Record<string, string>;

/** The preference key the snoozes are stored under (per user). */
export const ALERTS_PREFERENCE_KEY = "admin-alerts";

export const SEVERITIES: AttentionSeverity[] = [
  "critical",
  "warning",
  "info",
  "success",
];

/** How long a `success` alert stays up after its `since` time. */
export const SUCCESS_SHOWN_MS = 24 * 60 * 60 * 1000;

export const SEVERITY_LABEL: Record<AttentionSeverity, string> = {
  critical: "Critical",
  warning: "Warning",
  info: "Info",
  success: "Done",
};

/** Payload `Pill` style per severity (Pill has no "info" style: gray). */
export const SEVERITY_PILL_STYLE = {
  critical: "error",
  warning: "warning",
  info: "light-gray",
  success: "success",
} as const;

/** How long an alert can be put away for. */
export const SNOOZE_OPTIONS = [
  { label: "Snooze 1 Day", hours: 24 },
  { label: "Snooze 1 Week", hours: 24 * 7 },
  { label: "Snooze 30 Days", hours: 24 * 30 },
] as const;

/** Home shows at most this many; the rest are behind "View All Alerts". */
export const HOME_MAX_BANNERS = 3;
export const HOME_MAX_PILLS = 6;
/** The bell's popup lists at most this many. */
export const POPUP_MAX = 8;

export function tagAlerts(
  source: string,
  sourceLabel: string,
  items: AttentionItem[],
): Alert[] {
  return items.map((item) => ({
    ...item,
    key: `${source}:${item.id}`,
    source,
    sourceLabel,
  }));
}

/**
 * Drop `success` alerts more than a day old (or with no time): they report
 * something that finished, not something to do.
 */
export function dropStaleSuccess(alerts: Alert[], now: Date = new Date()) {
  return alerts.filter(
    (a) =>
      a.severity !== "success" ||
      (a.since !== undefined &&
        now.getTime() - new Date(a.since).getTime() < SUCCESS_SHOWN_MS),
  );
}

/** Who may see an alert: admins see all; other staff only `audience: "staff"`. */
export function visibleAlerts(alerts: Alert[], isAdmin: boolean): Alert[] {
  return isAdmin ? alerts : alerts.filter((a) => a.audience === "staff");
}

/** Most urgent first, then the kit's own before modules', then by name. */
export function sortAlerts(alerts: Alert[]): Alert[] {
  const rank = (a: Alert) => SEVERITIES.indexOf(a.severity);
  return [...alerts].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      Number(b.source === "core") - Number(a.source === "core") ||
      a.sourceLabel.localeCompare(b.sourceLabel) ||
      a.title.localeCompare(b.title),
  );
}

/**
 * Split alerts into the ones to show and the ones put away. A critical alert
 * is never put away, and a snooze ends at its time.
 */
export function splitSnoozed(
  alerts: Alert[],
  snoozed: SnoozeState,
  now: Date = new Date(),
): { active: Alert[]; snoozed: Alert[] } {
  const isSnoozed = (alert: Alert) => {
    if (alert.severity === "critical") return false;
    const until = snoozed[alert.key];
    return until !== undefined && new Date(until).getTime() > now.getTime();
  };
  return {
    active: alerts.filter((a) => !isSnoozed(a)),
    snoozed: alerts.filter(isSnoozed),
  };
}

/** Drop snoozes that have ended, so the stored state doesn't grow. */
export function pruneSnoozes(
  snoozed: SnoozeState,
  now: Date = new Date(),
): SnoozeState {
  return Object.fromEntries(
    Object.entries(snoozed).filter(
      ([, until]) => new Date(until).getTime() > now.getTime(),
    ),
  );
}

export function snoozeUntil(hours: number, now: Date = new Date()): string {
  return new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();
}

export function countBySeverity(
  alerts: Alert[],
): Record<AttentionSeverity, number> {
  return {
    critical: alerts.filter((a) => a.severity === "critical").length,
    warning: alerts.filter((a) => a.severity === "warning").length,
    info: alerts.filter((a) => a.severity === "info").length,
    success: alerts.filter((a) => a.severity === "success").length,
  };
}

/** The bell's number: alerts that need someone (critical and warning). */
export function bellCount(alerts: Alert[]): number {
  const counts = countBySeverity(alerts);
  return counts.critical + counts.warning;
}

/**
 * Home → Needs Attention. Critical alerts, and warnings with nothing to
 * count, are banners with a button; everything else is a short task link,
 * with its count when it has one ("Reports 4"). Capped; `total` is all of
 * them, for "View All Alerts".
 */
export function homeAttention(active: Alert[]): {
  banners: Alert[];
  pills: Alert[];
  total: number;
} {
  const sorted = sortAlerts(active);
  const isBanner = (a: Alert) =>
    a.severity === "critical" ||
    a.severity === "success" ||
    (a.severity === "warning" && a.count === undefined);
  return {
    banners: sorted.filter(isBanner).slice(0, HOME_MAX_BANNERS),
    pills: sorted.filter((a) => !isBanner(a)).slice(0, HOME_MAX_PILLS),
    total: sorted.length,
  };
}

/** Alerts grouped by where they came from, the kit's own first. */
export function groupBySource(
  alerts: Alert[],
): { source: string; label: string; alerts: Alert[] }[] {
  const groups = new Map<string, { label: string; alerts: Alert[] }>();
  for (const alert of sortAlerts(alerts)) {
    const group = groups.get(alert.source) ?? {
      label: alert.sourceLabel,
      alerts: [],
    };
    group.alerts.push(alert);
    groups.set(alert.source, group);
  }
  return [...groups.entries()]
    .map(([source, group]) => ({ source, ...group }))
    .sort(
      (a, b) =>
        Number(b.source === "core") - Number(a.source === "core") ||
        a.label.localeCompare(b.label),
    );
}
