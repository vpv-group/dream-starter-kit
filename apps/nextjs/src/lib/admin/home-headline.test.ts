import { describe, expect, it } from "vitest";

import {
  clockFromStamp,
  fallbackHeadline,
  homeHeadline,
  localHourStamp,
} from "./home-headline";

// Weekdays: 0 Sun, 1 Mon, 2 Tue, 3 Wed, 4 Thu, 5 Fri, 6 Sat.
const at = (weekday: number, hour: number, day = 0) => ({
  hour,
  weekday,
  day,
});

describe("homeHeadline", () => {
  it("greets by time of day with the first name", () => {
    expect(homeHeadline(at(2, 9), { name: "Jane" }).title).toBe(
      "Good morning, Jane!",
    );
    expect(homeHeadline(at(2, 14), { name: "Jane" }).title).toBe(
      "Good afternoon, Jane!",
    );
    expect(homeHeadline(at(2, 19), { name: "Jane" }).title).toBe(
      "Good evening, Jane!",
    );
    expect(homeHeadline(at(2, 23), { name: "Jane" }).title).toBe(
      "Working late, Jane?",
    );
    expect(homeHeadline(at(2, 2), { name: "Jane" }).title).toMatch(
      /^(Burning the midnight oil|Up late), Jane\?$/,
    );
  });

  it("drops the name cleanly when it isn't known", () => {
    expect(homeHeadline(at(3, 19)).title).toBe("Good evening!");
    expect(homeHeadline(at(3, 19), { name: "  " }).title).toBe("Good evening!");
  });

  it("has day-of-week moments", () => {
    expect(homeHeadline(at(1, 8), { name: "Jane" })).toEqual({
      title: "Happy Monday, Jane!",
      subtitle: "Let's set the pace for the week.",
    });
    expect(homeHeadline(at(5, 15)).title).toBe("Happy Friday!");
    expect(homeHeadline(at(6, 11)).title).toBe("Happy Saturday!");
    expect(homeHeadline(at(0, 18)).title).toBe("Happy Sunday!");
    // Monday afternoon and Friday morning are ordinary.
    expect(homeHeadline(at(1, 14)).title).toBe("Good afternoon!");
    expect(homeHeadline(at(5, 9)).title).toBe("Good morning!");
    // Late night wins over the day.
    expect(homeHeadline(at(6, 1)).title).toMatch(/\?$/);
  });

  it("rotates the subtitle by day and names the site", () => {
    const subtitles = new Set(
      [0, 1, 2].map(
        (day) => homeHeadline(at(3, 9, day), { appName: "Acme" }).subtitle,
      ),
    );
    expect(subtitles.size).toBe(3);
    expect(subtitles).toContain("Let's keep growing Acme.");
    expect(homeHeadline(at(3, 19, 0)).subtitle).toBe(
      "Let's continue growing your business.",
    );
  });
});

describe("clock", () => {
  it("reads the local hour and weekday from a stamp", () => {
    // 1970-01-01 (day 0) was a Thursday.
    expect(clockFromStamp(0)).toEqual({ hour: 0, weekday: 4, day: 0 });
    expect(clockFromStamp(24 * 3 + 17)).toEqual({
      hour: 17,
      weekday: 0,
      day: 3,
    });
  });

  it("round-trips a local date", () => {
    const date = new Date(2026, 10, 30, 18, 45); // Mon 30 Nov 2026, 6:45pm local
    const clock = clockFromStamp(localHourStamp(date));
    expect(clock.hour).toBe(18);
    expect(clock.weekday).toBe(1);
  });
});

describe("fallbackHeadline", () => {
  it("welcomes back without a clock", () => {
    expect(fallbackHeadline({ name: "Jane", appName: "Acme" })).toEqual({
      title: "Welcome back, Jane!",
      subtitle: "Let's keep growing Acme.",
    });
  });
});
