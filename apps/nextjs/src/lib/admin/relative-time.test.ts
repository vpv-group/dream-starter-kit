import { describe, expect, it } from "vitest";

import { timeAgo } from "./relative-time";

const now = new Date("2026-11-28T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("timeAgo", () => {
  it("reads like a person would say it", () => {
    expect(timeAgo(ago(20_000), now)).toBe("Just now");
    expect(timeAgo(ago(MIN), now)).toBe("1 minute ago");
    expect(timeAgo(ago(45 * MIN), now)).toBe("45 minutes ago");
    expect(timeAgo(ago(HOUR), now)).toBe("1 hour ago");
    expect(timeAgo(ago(5 * HOUR), now)).toBe("5 hours ago");
    expect(timeAgo(ago(DAY), now)).toBe("Yesterday");
    expect(timeAgo(ago(3 * DAY), now)).toBe("3 days ago");
  });

  it("shows a date after a week, with the year when it differs", () => {
    expect(timeAgo("2026-11-10T12:00:00Z", now)).toBe("Nov 10");
    expect(timeAgo("2025-03-02T12:00:00Z", now)).toBe("Mar 2, 2025");
  });

  it("is empty for a missing or unreadable date", () => {
    expect(timeAgo(null, now)).toBe("");
    expect(timeAgo("not a date", now)).toBe("");
  });
});
