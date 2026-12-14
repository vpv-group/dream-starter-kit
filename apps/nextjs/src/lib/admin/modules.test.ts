import { describe, expect, it } from "vitest";

import {
  alertsLabel,
  CONNECTION_LABEL,
  CONNECTION_PILL_STYLE,
  connectorLabel,
  hasOwnSettings,
  modulePath,
  moduleSettingsPath,
} from "./modules";

describe("module naming in /admin", () => {
  it("names a connector after its service", () => {
    expect(connectorLabel("Stripe")).toBe("Stripe Connector");
    expect(connectorLabel("Slack Adapter")).toBe("Slack Connector");
    expect(connectorLabel("Intercom Connector")).toBe("Intercom Connector");
  });

  it("builds a module's admin paths from its slug", () => {
    expect(modulePath("chat")).toBe("/modules/chat");
    expect(moduleSettingsPath("billing")).toBe("/module-settings/billing");
  });

  it("has a label and a pill style for every connection status", () => {
    for (const status of ["connected", "not-connected", "error"] as const) {
      expect(CONNECTION_LABEL[status]).toBeTruthy();
      expect(CONNECTION_PILL_STYLE[status]).toBeTruthy();
    }
    expect(CONNECTION_LABEL["not-connected"]).toBe("Not Connected");
  });

  it("counts alerts in words, and says nothing at zero", () => {
    expect(alertsLabel(0)).toBeNull();
    expect(alertsLabel(1)).toBe("1 alert");
    expect(alertsLabel(3)).toBe("3 alerts");
  });
});

describe("hasOwnSettings", () => {
  const panels = [
    { slug: "crm" },
    { slug: "billing" },
    { slug: "billing-adapter-stripe", page: "billing" },
  ];

  it("counts a Payload settings global", () => {
    expect(hasOwnSettings({ slug: "docs", hasSettings: true }, panels)).toBe(
      true,
    );
  });

  it("counts a settings panel of the module's own (client portal, CRM)", () => {
    expect(hasOwnSettings({ slug: "crm", hasSettings: false }, panels)).toBe(
      true,
    );
  });

  it("doesn't count a panel drawn on another module's page", () => {
    expect(
      hasOwnSettings(
        { slug: "billing-adapter-stripe", hasSettings: false },
        panels,
      ),
    ).toBe(false);
  });

  it("is false with neither", () => {
    expect(
      hasOwnSettings({ slug: "reminders", hasSettings: false }, panels),
    ).toBe(false);
  });
});
