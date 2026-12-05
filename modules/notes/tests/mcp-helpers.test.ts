import { describe, expect, it } from "vitest";

import {
  extractTextFromPlate,
  parseDiscussions,
} from "../src/server/mcp-helpers";

describe("extractTextFromPlate", () => {
  it("walks nested Plate nodes", () => {
    const doc = [
      { type: "h1", children: [{ text: "Hello" }] },
      { type: "p", children: [{ text: "world" }] },
    ];
    expect(extractTextFromPlate(doc)).toBe("Hello world");
  });
});

describe("parseDiscussions", () => {
  it("returns an empty list for invalid input", () => {
    expect(parseDiscussions(null)).toEqual([]);
    expect(parseDiscussions({})).toEqual([]);
  });
});
