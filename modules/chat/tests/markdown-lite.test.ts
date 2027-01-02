import { describe, expect, it } from "vitest";

import { parseInline, parseMarkdown } from "../src/markdown-lite";

describe("parseInline", () => {
  it("reads bold, italic, code and links", () => {
    expect(
      parseInline(
        "Get an **EIN** from the *IRS* with `SS-4`: [apply](https://irs.gov/ein).",
      ),
    ).toEqual([
      { text: "Get an " },
      { text: "EIN", bold: true },
      { text: " from the " },
      { text: "IRS", italic: true },
      { text: " with " },
      { text: "SS-4", code: true },
      { text: ": " },
      { text: "apply", href: "https://irs.gov/ein" },
      { text: "." },
    ]);
  });

  it("keeps a link that is not http(s) as plain text", () => {
    expect(parseInline("[x](javascript:alert(1))")[0]).toEqual({ text: "x" });
    expect(parseInline("[mail](mailto:a@b.c)")).toEqual([{ text: "mail" }]);
  });

  it("reads an address with parentheses in it", () => {
    expect(parseInline("[LLC](https://x.org/LLC_(US)).")).toEqual([
      { text: "LLC", href: "https://x.org/LLC_(US)" },
      { text: "." },
    ]);
  });

  it("stays fast on long runs of unfinished links", () => {
    const started = performance.now();
    for (const text of ["[".repeat(200_000), "[!](".repeat(50_000)]) {
      expect(parseInline(text)).toEqual([{ text }]);
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("leaves stray marks alone", () => {
    expect(parseInline("2 * 3 = 6 and a_b_c")).toEqual([
      { text: "2 * 3 = 6 and a_b_c" },
    ]);
  });
});

describe("parseMarkdown", () => {
  it("splits paragraphs, headings and lists", () => {
    const blocks = parseMarkdown(
      "## Next step\n\nDo this:\n\n1. Pick a state\n2. File\n\n- one\n* two\n\nDone.",
    );
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "list",
      "paragraph",
    ]);
    expect(blocks[0]).toMatchObject({ level: 2 });
    expect(blocks[2]).toMatchObject({ ordered: true });
    expect(blocks[2]?.type === "list" && blocks[2].items).toHaveLength(2);
    expect(blocks[3]).toMatchObject({ ordered: false });
  });

  it("keeps code as written, also while the fence is still open", () => {
    expect(parseMarkdown("```ts\nconst a = **1**;\n```\nafter")).toEqual([
      {
        type: "code",
        text: "const a = **1**;",
        language: "ts",
        open: false,
      },
      { type: "paragraph", spans: [{ text: "after" }] },
    ]);
    expect(parseMarkdown("```\nhalf")).toEqual([
      { type: "code", text: "half", language: "", open: true },
    ]);
  });

  it("reads a table, also with fewer cells in a row", () => {
    expect(
      parseMarkdown(
        "| Plan | Price |\n|---|:-:|\n| Pro | $5 \\| mo |\n| Free |\n\nEnd",
      ),
    ).toEqual([
      {
        type: "table",
        header: [[{ text: "Plan" }], [{ text: "Price" }]],
        rows: [
          [[{ text: "Pro" }], [{ text: "$5 | mo" }]],
          [[{ text: "Free" }], []],
        ],
      },
      { type: "paragraph", spans: [{ text: "End" }] },
    ]);
  });

  it("keeps a bar in a sentence as text", () => {
    expect(parseMarkdown("this | that\nand more")[0]?.type).toBe("paragraph");
  });

  it("reads quotes, rules and strikethrough", () => {
    expect(parseMarkdown("> one\n> two\n\n---\n~~old~~ new")).toEqual([
      { type: "quote", spans: [{ text: "one\ntwo" }] },
      { type: "rule" },
      {
        type: "paragraph",
        spans: [{ text: "old", strike: true }, { text: " new" }],
      },
    ]);
  });

  it("reads a formula once its end has arrived", () => {
    const math = [{ type: "math", text: "a^2 + b^2" }];
    expect(parseMarkdown("$$a^2 + b^2$$")).toEqual(math);
    expect(parseMarkdown("$$\na^2 + b^2\n$$")).toEqual(math);
    expect(parseMarkdown("$$\na^2")[0]?.type).toBe("paragraph");
    expect(parseMarkdown("It costs $5 or $10")[0]?.type).toBe("paragraph");
  });

  it("returns nothing for an empty answer", () => {
    expect(parseMarkdown("  \n\n")).toEqual([]);
  });
});
