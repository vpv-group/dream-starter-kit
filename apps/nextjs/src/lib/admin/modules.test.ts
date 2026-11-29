import { describe, expect, it } from "vitest";

import {
  alertsLabel,
  CONNECTION_LABEL,
  CONNECTION_PILL_STYLE,
  connectorLabel,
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
