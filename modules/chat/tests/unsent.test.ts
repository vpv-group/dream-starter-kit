import { describe, expect, it } from "vitest";

import { isUnsent } from "../src/unsent";

const row = (id: string, role: string, content: string) => ({
  id,
  role,
  content,
});

describe("isUnsent", () => {
  it("gives the text back when the server never saved it", () => {
    expect(isUnsent("Hi", new Set(), [])).toBe(true);
  });

  it("does not when the thread already shows it", () => {
    expect(isUnsent("Hi", new Set(), [row("1", "user", "Hi")])).toBe(false);
  });

  it("is not fooled by the same words sent earlier, or by an answer", () => {
    const rows = [row("1", "user", "Hi"), row("2", "assistant", "Hi")];
    expect(isUnsent("Hi", new Set(["1"]), rows)).toBe(true);
  });
});
