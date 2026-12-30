import { describe, expect, it } from "vitest";

import { DEFAULT_WELCOME, resolveWelcome } from "../src/welcome";

describe("resolveWelcome", () => {
  it("falls back to the defaults on a site that never saved it", () => {
    expect(resolveWelcome({})).toEqual(DEFAULT_WELCOME);
    expect(DEFAULT_WELCOME.suggestions).toEqual([]);
  });

  it("uses what staff wrote", () => {
    expect(
      resolveWelcome({
        welcomeTitle: "  Ask Dream  ",
        welcomeText: "About your company and developer accounts.",
        welcomeSuggestions: "What is an EIN?\n\n  How long does Apple take?  ",
      }),
    ).toEqual({
      title: "Ask Dream",
      text: "About your company and developer accounts.",
      suggestions: ["What is an EIN?", "How long does Apple take?"],
    });
  });

  it("keeps a blank title from showing, but lets the text be empty", () => {
    const welcome = resolveWelcome({ welcomeTitle: "  ", welcomeText: "" });
    expect(welcome.title).toBe(DEFAULT_WELCOME.title);
    expect(welcome.text).toBe("");
  });

  it("shows at most four suggestions, without repeats or very long ones", () => {
    const welcome = resolveWelcome({
      welcomeSuggestions: ["a", "b", "a", "c", "d", "e", "x".repeat(300)].join(
        "\r\n",
      ),
    });
    expect(welcome.suggestions).toEqual(["a", "b", "c", "d"]);
    expect(
      resolveWelcome({ welcomeSuggestions: "y".repeat(300) }).suggestions[0],
    ).toHaveLength(120);
  });
});
