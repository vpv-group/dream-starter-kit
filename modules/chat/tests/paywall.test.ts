import { describe, expect, it } from "vitest";

import type { ChatSettings, PaywallSettings } from "../src/payload/settings";
import {
  decidePaywall,
  periodStart,
  renewsInText,
  rollingMeter,
} from "../src/server/paywall";
import { DEFAULT_PAYWALL, resolveChatSettings } from "../src/server/settings";

const p = (over: Partial<PaywallSettings> = {}): PaywallSettings => ({
  ...DEFAULT_PAYWALL,
  ...over,
});
const free = { isPremium: false, isLoggedIn: true };
const paid = { isPremium: true, isLoggedIn: true };

describe("decidePaywall", () => {
  it("never limits paid members", () => {
    expect(
      decidePaywall(p({ hardEnabled: true, meteredEnabled: true }), paid, 999),
    ).toEqual({ blocked: false, reason: null, remaining: null });
  });

  it("lets everyone chat when no paywall is on", () => {
    expect(decidePaywall(p(), free, 999).blocked).toBe(false);
  });

  it("hard paywall blocks members without a plan", () => {
    expect(decidePaywall(p({ hardEnabled: true }), free, 0)).toEqual({
      blocked: true,
      reason: "hard",
      remaining: null,
    });
  });

  it("hard paywall for registered accounts lets signed-in members through", () => {
    expect(
      decidePaywall(p({ hardEnabled: true, hardRequires: "members" }), free, 0)
        .blocked,
    ).toBe(false);
  });

  it("metered paywall counts down, then blocks", () => {
    const meter = p({ meteredEnabled: true, meteredLimit: 3 });
    expect(decidePaywall(meter, free, 1)).toEqual({
      blocked: false,
      reason: null,
      remaining: 2,
    });
    expect(decidePaywall(meter, free, 3)).toEqual({
      blocked: true,
      reason: "metered",
      remaining: 0,
    });
  });

  it("hard + metered is a free trial, then the hard paywall", () => {
    const both = p({
      hardEnabled: true,
      meteredEnabled: true,
      meteredLimit: 2,
    });
    expect(decidePaywall(both, free, 1).blocked).toBe(false);
    expect(decidePaywall(both, free, 2)).toMatchObject({
      blocked: true,
      reason: "hard",
    });
  });
});

describe("periodStart", () => {
  const now = new Date("2026-11-26T15:30:00Z"); // a Thursday

  it("starts each calendar period in UTC", () => {
    expect(periodStart("day", now)?.toISOString()).toBe(
      "2026-11-26T00:00:00.000Z",
    );
    expect(periodStart("week", now)?.toISOString()).toBe(
      "2026-11-23T00:00:00.000Z",
    );
    expect(periodStart("month", now)?.toISOString()).toBe(
      "2026-11-01T00:00:00.000Z",
    );
    expect(periodStart("year", now)?.toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    expect(periodStart("lifetime", now)).toBeNull();
  });

  it("treats Sunday as the end of the week", () => {
    expect(
      periodStart("week", new Date("2026-11-29T23:00:00Z"))?.toISOString(),
    ).toBe("2026-11-23T00:00:00.000Z");
  });
});

describe("resolveChatSettings", () => {
  const raw = (over: Partial<ChatSettings> = {}) =>
    ({
      maxHistoryMessages: 20,
      universalPrompt: "",
      skillsFeatureEnabled: false,
      keywordThreshold: 0.6,
      useLlmFallback: true,
      llmFallbackModel: "x/y",
      stickinessTurns: 2,
      transcriptionEnabled: false,
      transcriptionModel: "openai/whisper-1",
      maxAudioMB: 25,
      knowledgeEnabled: false,
      knowledgeMaxPassages: 6,
      knowledgeMinSimilarity: 0.3,
      disallowPromptTraining: true,
      zeroDataRetention: false,
      paywall: undefined as unknown as PaywallSettings,
      ...over,
    }) as ChatSettings;

  it("falls back to the bundled catalog and default sources when lists are empty", () => {
    const s = resolveChatSettings(raw({ models: [], knowledgeSources: [] }));
    expect(s.models.length).toBeGreaterThan(0);
    expect(s.models.some((m) => m.model === s.defaultModel)).toBe(true);
    expect(s.knowledgeSources.map((k) => k.collection)).toContain("posts");
    expect(s.paywall).toEqual(DEFAULT_PAYWALL);
  });

  it("keeps a valid default and replaces one that was removed", () => {
    const models = [
      { model: "a/one", name: "One" },
      { model: "b/two", name: "Two" },
    ];
    expect(
      resolveChatSettings(raw({ models, defaultModel: "b/two" })).defaultModel,
    ).toBe("b/two");
    expect(
      resolveChatSettings(raw({ models, defaultModel: "gone/x" })).defaultModel,
    ).toBe("a/one");
  });

  it("fills paywall fields a saved page left empty", () => {
    const s = resolveChatSettings(
      raw({
        paywall: {
          meteredEnabled: true,
          meteredLimit: 5,
          ctaUrl: null,
        } as unknown as PaywallSettings,
      }),
    );
    expect(s.paywall.meteredLimit).toBe(5);
    expect(s.paywall.ctaUrl).toBe("/pricing");
    expect(s.paywall.meteredPeriod).toBe("month");
  });
});

describe("rollingMeter (Rolling Hours)", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  const ago = (hours: number) =>
    new Date(now.getTime() - hours * 3_600_000).toISOString();
  const rolling = (over: Partial<PaywallSettings> = {}) =>
    p({
      meteredEnabled: true,
      meteredPeriod: "rolling",
      meteredLimit: 3,
      meteredWindowHours: 5,
      meteredWeeklyLimit: 0,
      ...over,
    });

  it("counts only messages inside the window", () => {
    expect(rollingMeter(rolling(), [ago(1), ago(4.9), ago(5.1)], now)).toEqual({
      used: 2,
      renewsAt: null,
    });
  });

  it("at the limit, says when the oldest message frees up", () => {
    const meter = rollingMeter(rolling(), [ago(1), ago(2), ago(4)], now);
    expect(meter.used).toBe(3);
    expect(meter.renewsAt).toBe("2026-12-29T13:00:00.000Z");
    expect(decidePaywall(rolling(), free, meter.used)).toEqual({
      blocked: true,
      reason: "metered",
      remaining: 0,
    });
  });

  it("over a lowered limit, waits until enough messages expire", () => {
    const meter = rollingMeter(
      rolling({ meteredLimit: 2 }),
      [ago(1), ago(2), ago(3), ago(4)],
      now,
    );
    // Three of the four must expire to get under 2: the one sent 2 hours
    // ago is the third, and it leaves the window in 3 hours.
    expect(meter.renewsAt).toBe("2026-12-29T15:00:00.000Z");
  });

  it("applies the 7-day cap as well", () => {
    const settings = rolling({ meteredLimit: 20, meteredWeeklyLimit: 4 });
    const sent = [ago(30), ago(50), ago(100), ago(160)];
    const meter = rollingMeter(settings, sent, now);
    // Nothing in the last 5 hours, but the week is used up.
    expect(decidePaywall(settings, free, meter.used).blocked).toBe(true);
    // The message sent 160 hours ago leaves the week in 8 hours.
    expect(meter.renewsAt).toBe("2026-12-29T20:00:00.000Z");
  });

  it("shows the tighter of the two as what is left", () => {
    const settings = rolling({ meteredLimit: 20, meteredWeeklyLimit: 80 });
    const sent = Array.from({ length: 78 }, (_, i) => ago(10 + i));
    const meter = rollingMeter(settings, sent, now);
    expect(decidePaywall(settings, free, meter.used).remaining).toBe(2);
    expect(meter.renewsAt).toBeNull();
  });

  it("waits for both when both are used up", () => {
    const settings = rolling({ meteredLimit: 2, meteredWeeklyLimit: 3 });
    const meter = rollingMeter(settings, [ago(1), ago(2), ago(100)], now);
    // Window frees at +3 h; the week only at +68 h.
    expect(meter.renewsAt).toBe(
      new Date(now.getTime() + 68 * 3_600_000).toISOString(),
    );
  });

  it("puts the wait in words for a channel reply", () => {
    expect(renewsInText(ago(-0.5), now)).toBe("in about 30 min");
    expect(renewsInText(ago(-2.25), now)).toBe("in about 2 h 15 min");
    expect(renewsInText(ago(-3), now)).toBe("in about 3 h");
    expect(renewsInText(ago(-50), now)).toBe("in about 3 days");
  });
});
