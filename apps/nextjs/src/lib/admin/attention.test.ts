import { describe, expect, it } from "vitest";

import type { AttentionItem } from "@acme/mod-kit/admin";

import {
  bellCount,
  countBySeverity,
  dropStaleSuccess,
  groupBySource,
  HOME_MAX_PILLS,
  homeAttention,
  pruneSnoozes,
  snoozeUntil,
  sortAlerts,
  splitSnoozed,
  tagAlerts,
  visibleAlerts,
} from "./attention";

const item = (
  over: Partial<AttentionItem> & { id: string },
): AttentionItem => ({
  severity: "warning",
  title: over.id,
  href: "/alerts",
  actionLabel: "Review",
  ...over,
});

const core = tagAlerts("core", "Core", [
  item({ id: "reports", count: 4, shortLabel: "Reports", audience: "staff" }),
  item({ id: "updates", severity: "info", count: 2 }),
  item({ id: "github", severity: "info" }),
]);
const billing = tagAlerts("billing", "Billing", [
  item({ id: "webhooks", severity: "critical" }),
  item({ id: "past-due", count: 2 }),
]);
const chat = tagAlerts("chat", "AI Chat", [item({ id: "gateway-missing" })]);
const all = [...core, ...billing, ...chat];

describe("alerts", () => {
  it("keys an alert by where it came from", () => {
    expect(billing.map((a) => a.key)).toEqual([
      "billing:webhooks",
      "billing:past-due",
    ]);
    expect(billing[0]?.sourceLabel).toBe("Billing");
  });

  it("orders by urgency, then the kit before modules, then by name", () => {
    expect(sortAlerts(all).map((a) => a.key)).toEqual([
      "billing:webhooks",
      "core:reports",
      "chat:gateway-missing",
      "billing:past-due",
      "core:github",
      "core:updates",
    ]);
  });

  it("shows other staff only what is marked for them", () => {
    expect(visibleAlerts(all, true)).toHaveLength(all.length);
    expect(visibleAlerts(all, false).map((a) => a.key)).toEqual([
      "core:reports",
    ]);
  });

  it("puts snoozed alerts away until their time, but never a critical one", () => {
    const now = new Date("2026-11-28T12:00:00Z");
    const later = snoozeUntil(24, now);
    expect(later).toBe("2026-11-29T12:00:00.000Z");
    const { active, snoozed } = splitSnoozed(
      all,
      {
        "core:reports": later,
        "billing:webhooks": later,
        "core:updates": "2026-11-28T11:00:00.000Z", // already over
      },
      now,
    );
    expect(snoozed.map((a) => a.key)).toEqual(["core:reports"]);
    expect(active.map((a) => a.key)).toContain("billing:webhooks");
    expect(active.map((a) => a.key)).toContain("core:updates");
  });

  it("drops snoozes that have ended", () => {
    const now = new Date("2026-11-28T12:00:00Z");
    expect(
      pruneSnoozes(
        {
          a: "2026-11-28T11:59:00.000Z",
          b: "2026-11-28T12:01:00.000Z",
        },
        now,
      ),
    ).toEqual({ b: "2026-11-28T12:01:00.000Z" });
  });

  it("counts what needs someone for the bell (not info)", () => {
    expect(countBySeverity(all)).toEqual({
      critical: 1,
      warning: 3,
      info: 2,
      success: 0,
    });
    expect(bellCount(all)).toBe(4);
    expect(bellCount([])).toBe(0);
  });

  it("splits Home into banners and short task links", () => {
    const home = homeAttention(all);
    // Critical, and warnings with nothing to count, get a banner and a button.
    expect(home.banners.map((a) => a.key)).toEqual([
      "billing:webhooks",
      "chat:gateway-missing",
    ]);
    // The rest are task links, with or without a count.
    expect(home.pills.map((a) => a.key)).toEqual([
      "core:reports",
      "billing:past-due",
      "core:github",
      "core:updates",
    ]);
    expect(home.total).toBe(all.length);
  });

  it("caps what Home shows and still reports the total", () => {
    const many = tagAlerts(
      "core",
      "Core",
      Array.from({ length: 10 }, (_, i) => item({ id: `q${i}`, count: 1 })),
    );
    const home = homeAttention(many);
    expect(home.pills).toHaveLength(HOME_MAX_PILLS);
    expect(home.total).toBe(10);
  });

  it("groups by source for the Alerts page, the kit first", () => {
    expect(groupBySource(all).map((g) => [g.label, g.alerts.length])).toEqual([
      ["Core", 3],
      ["AI Chat", 1],
      ["Billing", 2],
    ]);
  });

  it("shows a success for a day, as a banner, without ringing the bell", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    const done = tagAlerts("core", "Core", [
      item({ id: "fresh", severity: "success", since: "2026-11-29T01:00:00Z" }),
      item({ id: "old", severity: "success", since: "2026-11-27T12:00:00Z" }),
      item({ id: "undated", severity: "success" }),
    ]);
    const kept = dropStaleSuccess([...done, ...chat], now);
    expect(kept.map((a) => a.id)).toEqual(["fresh", "gateway-missing"]);
    expect(homeAttention(kept).banners.map((a) => a.id)).toContain("fresh");
    expect(bellCount(kept)).toBe(1);
    expect(sortAlerts(kept).at(-1)?.id).toBe("fresh");
  });
});
