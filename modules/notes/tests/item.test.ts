import { describe, expect, it } from "vitest";

import { createItemSchema } from "../src/validators/item";

describe("createItemSchema", () => {
  it("accepts a title", () => {
    expect(createItemSchema.parse({ title: "hi" }).title).toBe("hi");
  });
  it("rejects an empty title", () => {
    expect(createItemSchema.safeParse({ title: "" }).success).toBe(false);
  });
});
