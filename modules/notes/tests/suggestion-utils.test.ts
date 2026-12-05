import { describe, expect, it } from "vitest";

import {
  extractSuggestionsFromContent,
  parseSuggestionDocumentContent,
  suggestionCommentBody,
  suggestionDocumentContent,
  trimTrailingNewlines,
} from "../src/suggestion-utils";

describe("suggestion-utils", () => {
  it("extracts insert and remove suggestion marks", () => {
    const content = [
      {
        type: "p",
        children: [
          {
            text: "hello ",
          },
          {
            text: "world",
            suggestion: true,
            suggestion_abc: { id: "abc", type: "insert", userId: "u1" },
          },
          {
            text: " gone",
            suggestion: true,
            suggestion_xyz: { id: "xyz", type: "remove", userId: "u1" },
          },
        ],
      },
    ];
    const found = extractSuggestionsFromContent(content);
    expect(found).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          suggestionId: "abc",
          type: "insert",
          newText: "world",
        }),
        expect.objectContaining({
          suggestionId: "xyz",
          type: "remove",
          text: " gone",
        }),
      ]),
    );
  });

  it("formats comment bodies and document anchors", () => {
    expect(
      suggestionCommentBody({
        suggestionId: "1",
        type: "insert",
        text: "",
        newText: "add text",
      }),
    ).toBe('Add: "add text"');
    expect(suggestionDocumentContent("1")).toBe("suggestion:1");
    expect(parseSuggestionDocumentContent("suggestion:1")).toBe("1");
    expect(parseSuggestionDocumentContent("comment")).toBeNull();
  });

  it("trims trailing newlines without a regex", () => {
    expect(trimTrailingNewlines("a\n\n")).toBe("a");
  });
});
