import { describe, expect, it } from "vitest";

import { enrollmentProgress } from "./enrollment-progress";

describe("enrollmentProgress", () => {
  it("counts finished lessons", () => {
    expect(enrollmentProgress(null)).toBe("Not started");
    expect(
      enrollmentProgress([
        { completedAt: "2026-11-01" },
        { percent: 100 },
        { percent: 40 },
      ]),
    ).toBe("2 lessons done");
    expect(enrollmentProgress([{ percent: 100 }])).toBe("1 lesson done");
  });
});
