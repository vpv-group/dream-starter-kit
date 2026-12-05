import { describe, expect, it } from "vitest";

import {
  formatFeedDate,
  noteWasEdited,
  platePreviewLines,
} from "./helpers";

describe("feed view helpers", () => {
  it("formatFeedDate uses MM/DD/YYYY", () => {
    expect(formatFeedDate("2026-03-05T12:00:00.000Z")).toMatch(
      /^03\/05\/2026$/,
    );
    expect(formatFeedDate(null)).toBe("");
  });

  it("noteWasEdited compares created_at and updated_at", () => {
    expect(
      noteWasEdited({
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:30.000Z",
      }),
    ).toBe(false);
    expect(
      noteWasEdited({
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z",
      }),
    ).toBe(true);
  });

  it("platePreviewLines keeps paragraph breaks", () => {
    const text = platePreviewLines([
      { type: "p", children: [{ text: "First" }] },
      { type: "p", children: [{ text: "Second" }] },
    ]);
    expect(text).toBe("First\nSecond");
  });
});