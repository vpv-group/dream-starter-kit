import { describe, expect, it } from "vitest";

import { defineModule } from "@acme/mod-kit";

import {
  dayLabel,
  firstThreadId,
  groupByAge,
  renewsAtText,
  slashMatches,
  sourceSlot,
  startsNewMoment,
} from "../src/conversation";

describe("firstThreadId", () => {
  it("opens the newest chat from the app or the website", () => {
    expect(
      firstThreadId([
        { id: "slack", channel: "slack" },
        { id: "new", channel: "native" },
        { id: "old", channel: "web" },
      ]),
    ).toBe("new");
  });

  it("starts a new chat when there is none of the member's own", () => {
    expect(firstThreadId([])).toBeNull();
    expect(firstThreadId([{ id: "s", channel: "sms-sendblue" }])).toBeNull();
  });

  it("never opens on another module's chat by itself", () => {
    expect(
      firstThreadId([
        { id: "theirs", channel: "some-module" },
        { id: "mine", channel: "web" },
      ]),
    ).toBe("mine");
  });
});

describe("where a chat came from", () => {
  it("has a slot that a module can name in its manifest", () => {
    const { slots } = defineModule({
      slug: "helpdesk",
      name: "Helpdesk",
      version: "0.1.0",
      kitCompat: ">=2.13.0 <3",
      slots: { web: { [sourceSlot("helpdesk")]: "ChatIcon" } },
    });
    expect(slots.web).toEqual({ "chat.source-helpdesk": "ChatIcon" });
  });
});

describe("startsNewMoment", () => {
  it("writes a time above the first message and after an hour's pause", () => {
    const at = "2027-01-01T10:00:00Z";
    expect(startsNewMoment(undefined, at)).toBe(true);
    expect(startsNewMoment(at, "2027-01-01T10:59:59Z")).toBe(false);
    expect(startsNewMoment(at, "2027-01-01T11:00:00Z")).toBe(true);
  });
});

describe("dayLabel", () => {
  // Local times, so the calendar day is the phone's.
  const now = new Date(2027, 0, 8, 0, 30);
  const on = (...d: [number, number, number, number]) =>
    dayLabel(new Date(...d).toISOString(), now);

  it("counts calendar days, not 24-hour spans", () => {
    expect(on(2027, 0, 8, 0)).toBe("Today");
    expect(on(2027, 0, 7, 23)).toBe("Yesterday");
  });

  it("names the weekday for a week, then the date", () => {
    expect(on(2027, 0, 4, 9)).toBe("Monday");
    expect(on(2027, 0, 1, 9)).toBe("Jan 1");
    expect(on(2026, 11, 3, 9)).toBe("Dec 3, 2026");
  });
});

describe("groupByAge", () => {
  it("uses the web's headings and keeps the order", () => {
    const now = new Date(2027, 0, 20, 12);
    const at = (daysAgo: number) => ({
      created_at: new Date(2027, 0, 20 - daysAgo, 9).toISOString(),
    });
    expect(
      groupByAge([at(0), at(1), at(2), at(7), at(8), at(30), at(31)], now).map(
        (g) => [g.title, g.threads.length],
      ),
    ).toEqual([
      ["Today", 1],
      ["Yesterday", 1],
      ["Last 7 days", 2],
      ["Last 30 days", 2],
      ["Older", 1],
    ]);
  });
});

describe("renewsAtText", () => {
  it("names the day only when it is most of a day away", () => {
    const now = new Date(2027, 0, 4, 9);
    const soon = new Date(2027, 0, 4, 15, 40).toISOString();
    const later = new Date(2027, 0, 6, 9).toISOString();
    expect(renewsAtText(soon, now)).toMatch(/^at 3:40/);
    expect(renewsAtText(later, now)).toMatch(/^on Wednesday at 9:00/);
  });
});

describe("slashMatches", () => {
  it("offers commands while a name is typed, and never for a path", () => {
    expect(slashMatches("/").map((c) => c.name)).toEqual([
      "new",
      "model",
      "theme",
      "delete",
    ]);
    expect(slashMatches("/MO").map((c) => c.name)).toEqual(["model"]);
    expect(slashMatches("/usr/bin")).toEqual([]);
    expect(slashMatches("and/or")).toEqual([]);
  });
});
