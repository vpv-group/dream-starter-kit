import { describe, expect, it } from "vitest";

import { complianceKeyword, isSmsChannel } from "../src/server/compliance";

describe("complianceKeyword", () => {
  it("treats STOP and friends as opt-out on SMS channels", () => {
    expect(complianceKeyword("sms-sendblue", " Stop ")).toBe("stop");
    expect(complianceKeyword("twilio-sms", "CANCEL")).toBe("stop");
    expect(complianceKeyword("sms-sendblue", "help")).toBe("help");
    expect(complianceKeyword("sms-sendblue", "start")).toBe("start");
  });

  it("leaves ordinary messages alone", () => {
    expect(complianceKeyword("sms-sendblue", "please stop by at 5")).toBeNull();
  });

  it("does not unsubscribe a Slack user who writes 'stop' or 'cancel'", () => {
    for (const channel of ["slack", "teams", "discord", "web"]) {
      expect(complianceKeyword(channel, "stop")).toBeNull();
      expect(complianceKeyword(channel, "cancel")).toBeNull();
      expect(complianceKeyword(channel, "help")).toBeNull();
    }
  });

  it("recognises SMS channel slugs", () => {
    expect(isSmsChannel("sms-sendblue")).toBe(true);
    expect(isSmsChannel("twilio-sms")).toBe(true);
    expect(isSmsChannel("slack")).toBe(false);
  });
});
