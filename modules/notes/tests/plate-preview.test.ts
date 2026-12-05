import { describe, expect, it } from "vitest";

import { platePreview } from "../src/web/views/helpers";

describe("platePreview", () => {
  it("joins paragraph text", () => {
    const text = platePreview([
      { type: "p", children: [{ text: "Hello " }, { text: "world" }] },
      { type: "p", children: [{ text: "Line two" }] },
    ]);
    expect(text).toBe("Hello world Line two");
  });

  it("truncates long previews", () => {
    const long = "a".repeat(200);
    const text = platePreview(
      [{ type: "p", children: [{ text: long }] }],
      50,
    );
    expect(text.length).toBe(50);
    expect(text.endsWith("…")).toBe(true);
  });
});