import { describe, expect, it } from "vitest";

import {
  fillSetupLine,
  nextVisits,
  SETUP_LINES,
  setupHeadline,
  setupLinePool,
} from "./setup-headline";

const opts = { name: "Jane", appName: "Acme" };

describe("setup lines", () => {
  it("has 20+ distinct, finished sentences", () => {
    expect(SETUP_LINES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(SETUP_LINES).size).toBe(SETUP_LINES.length);
    for (const line of SETUP_LINES) expect(line).toMatch(/[.!]$/);
  });

  it("only counts steps where there are at least two", () => {
    for (let total = 2; total <= 10; total++) {
      for (let done = 0; done <= total; done++) {
        for (const sessions of [1, 2, 6]) {
          for (const line of setupLinePool({ done, total, sessions })) {
            expect(fillSetupLine(line, { done, total })).not.toMatch(
              /\b[01] steps\b|\{/,
            );
          }
        }
      }
    }
  });
});

describe("setupLinePool", () => {
  it("welcomes a first visit", () => {
    expect(setupLinePool({ done: 1, total: 7, sessions: 1 })).toContain(
      "A few steps below and your site is ready.",
    );
  });

  it("follows progress on later visits", () => {
    expect(setupLinePool({ done: 1, total: 7, sessions: 2 })).toContain(
      "Let's pick up where you left off. A few quick steps below.",
    );
    expect(setupLinePool({ done: 3, total: 7, sessions: 2 })).toContain(
      "Nice progress! {remaining} steps to go.",
    );
    expect(setupLinePool({ done: 5, total: 7, sessions: 2 })).toContain(
      "So close! Just {remaining} steps left.",
    );
  });

  it("says one step left whatever the visit", () => {
    for (const sessions of [1, 3, 20]) {
      expect(setupLinePool({ done: 6, total: 7, sessions })).toContain(
        "Just one step left. You're almost live!",
      );
    }
  });

  it("is gentle with someone who keeps coming back early on", () => {
    expect(setupLinePool({ done: 1, total: 7, sessions: 6 })).toContain(
      "No rush! Pick up right where you left off below.",
    );
    expect(setupLinePool({ done: 1, total: 7, sessions: 2 })).not.toContain(
      "No rush! Pick up right where you left off below.",
    );
  });
});

describe("setupHeadline", () => {
  it("welcomes, then welcomes back", () => {
    const stage = { done: 1, total: 7 };
    expect(setupHeadline({ ...stage, sessions: 1 }, opts).title).toBe(
      "Welcome to Acme, Jane!",
    );
    expect(setupHeadline({ ...stage, sessions: 4 }, opts).title).toBe(
      "Welcome back to Acme, Jane!",
    );
    expect(
      setupHeadline({ ...stage, sessions: 4 }, { appName: "Acme" }).title,
    ).toBe("Welcome back to Acme!");
  });

  it("fills in the counts", () => {
    const { subtitle } = setupHeadline(
      { done: 3, total: 7, sessions: 2 },
      { ...opts, random: () => 0 },
    );
    expect(subtitle).toBe("Nice progress! 4 steps to go.");
  });

  it("never repeats the last line", () => {
    const stage = { done: 6, total: 7, sessions: 3 };
    let previous: string | undefined;
    for (let i = 0; i < 50; i++) {
      const { line } = setupHeadline(stage, { ...opts, previous });
      expect(line).not.toBe(previous);
      previous = line;
    }
  });
});

describe("nextVisits", () => {
  const now = new Date("2026-11-30T18:00:00Z");
  const ago = (minutes: number) =>
    new Date(now.getTime() - minutes * 60_000).toISOString();

  it("starts at one", () => {
    expect(nextVisits(null, now)).toEqual({
      sessions: 1,
      lastSeenAt: now.toISOString(),
    });
  });

  it("counts a new session after a 30-minute gap, not a reload", () => {
    expect(nextVisits({ sessions: 3, lastSeenAt: ago(5) }, now).sessions).toBe(
      3,
    );
    expect(nextVisits({ sessions: 3, lastSeenAt: ago(45) }, now).sessions).toBe(
      4,
    );
  });

  it("keeps the last line shown", () => {
    expect(
      nextVisits({ sessions: 2, lastSeenAt: ago(1), lastSetupLine: "Hi." }, now)
        .lastSetupLine,
    ).toBe("Hi.");
  });
});
