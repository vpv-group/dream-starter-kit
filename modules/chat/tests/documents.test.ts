import { describe, expect, it } from "vitest";

import type { LiveDocument } from "../src/document-stream";
import { readDocumentPart } from "../src/document-stream";
import {
  applySuggestion,
  changesBetween,
  columnName,
  editableRows,
  restoreTime,
  sheetRows,
  toCsv,
} from "../src/documents";

const read = (...parts: [string, unknown?][]) =>
  parts.reduce<LiveDocument | null>(
    (doc, [type, data]) => readDocumentPart(doc, { type, data }),
    null,
  );

describe("readDocumentPart", () => {
  it("builds a new document piece by piece", () => {
    const start: [string, unknown?][] = [
      ["data-kind", "text"],
      ["data-id", "d1"],
      ["data-title", "Plan"],
      ["data-clear", null],
      ["data-textDelta", "One "],
      ["data-textDelta", "two"],
    ];
    const doc = {
      id: "d1",
      kind: "text",
      title: "Plan",
      content: "One two",
      writing: true,
    };
    expect(read(...start)).toEqual(doc);
    expect(read(...start, ["data-finish", null])).toEqual({
      ...doc,
      writing: false,
    });
  });

  it("replaces code and sheets, which arrive whole each time", () => {
    expect(
      read(["data-codeDelta", "a"], ["data-codeDelta", "ab"]),
    ).toMatchObject({ kind: "code", content: "ab" });
  });

  it("starts over for a rewrite, which names no document", () => {
    expect(
      read(
        ["data-kind", "text"],
        ["data-id", "d1"],
        ["data-textDelta", "old"],
        ["data-finish"],
        ["data-clear"],
        ["data-sheetDelta", "a,b"],
      ),
    ).toEqual({
      id: null,
      kind: "sheet",
      title: "",
      content: "a,b",
      writing: true,
    });
  });

  it("ignores parts that aren't about a document", () => {
    expect(read(["data-chat-title", "Hi"])).toBeNull();
  });
});

describe("sheets", () => {
  it("makes rows the same width", () => {
    expect(sheetRows('Name,Note\n"Lee, A"\n\nKim,"two\nlines"')).toEqual([
      ["Name", "Note"],
      ["Lee, A", ""],
      ["Kim", "two\nlines"],
    ]);
    expect(sheetRows("")).toEqual([]);
  });

  it("gives room to grow, and drops what stayed empty", () => {
    const csv = 'a,b\n1,"2, 3"';
    const rows = editableRows(csv);
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.length === 3)).toBe(true);
    expect(toCsv(rows)).toBe(csv);
    expect(editableRows("")).toEqual([[""]]);
    expect(toCsv([[""]])).toBe("");
  });

  it("names columns like a spreadsheet", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnName)).toEqual([
      "A",
      "Z",
      "AA",
      "AZ",
      "BA",
      "ZZ",
      "AAA",
    ]);
  });
});

it("shows what changed between two versions", () => {
  expect(changesBetween("Meet on Monday.", "Meet on Friday.")).toEqual([
    { type: "same", text: "Meet on " },
    { type: "removed", text: "Monday" },
    { type: "added", text: "Friday" },
    { type: "same", text: "." },
  ]);
});

it("keeps the restored version, whose saved time has microseconds", () => {
  // Saved at .123456, sent to the app as .123, compared with "later than".
  const sent = Date.parse(
    restoreTime({ createdAt: "2027-01-02T10:00:00.123Z" }),
  );
  expect(sent).toBe(Date.parse("2027-01-02T10:00:00.124Z"));
});

it("puts a suggestion in place as written, or not at all", () => {
  const suggestion = { originalText: "a cat", suggestedText: "$& a dog" };
  expect(applySuggestion("I saw a cat.", suggestion)).toBe("I saw $& a dog.");
  expect(applySuggestion("I saw a bird.", suggestion)).toBeNull();
  expect(
    applySuggestion("Text", { originalText: "", suggestedText: "x" }),
  ).toBeNull();
});
