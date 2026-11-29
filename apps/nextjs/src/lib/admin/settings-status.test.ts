import { describe, expect, it } from "vitest";

import {
  aiStatus,
  authStatus,
  communityStatus,
  licenseStatus,
  profileFieldsStatus,
  themeStatus,
} from "./settings-status";

describe("All Settings status lines", () => {
  it("lists the sign-in methods that are on", () => {
    expect(
      authStatus({
        loginMethods: [
          { method: "password", enabled: true },
          { method: "google", enabled: false },
          { method: "magicLink", enabled: true },
        ],
      }).line,
    ).toBe("Sign-in: Password, Magic Link");
    expect(authStatus(null).pill?.label).toBe("Check");
  });

  it("flags unpublished theme changes", () => {
    expect(themeStatus("draft", null)).toEqual({
      line: "The built-in theme",
      pill: { label: "Unpublished Changes", style: "warning" },
    });
    expect(
      themeStatus("published", "2026-11-29T10:00:00Z").pill,
    ).toBeUndefined();
  });

  it("describes the other settings", () => {
    expect(aiStatus({ enabled: false }).pill?.label).toBe("Off");
    expect(aiStatus(null).line).toBe("Image generation is on");
    expect(communityStatus({ commentsNeedApproval: true }).line).toBe(
      "Comments wait for approval",
    );
    expect(profileFieldsStatus({ fields: [{}] }).line).toBe(
      "1 extra field on member profiles",
    );
    expect(licenseStatus(null).pill?.label).toBe("Not Registered");
    expect(licenseStatus({ licenseKeyPrefix: "ds_ab" }).pill?.label).toBe(
      "Active",
    );
  });
});
