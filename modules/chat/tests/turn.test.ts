import { describe, expect, it, vi } from "vitest";

import { streamBodySchema } from "../src/server/turn";

vi.mock("server-only", () => ({}));

describe("the module a new chat started in", () => {
  const takes = (source: unknown) =>
    streamBodySchema.safeParse({ id: crypto.randomUUID(), source }).success;

  it("is a module's name and nothing else", () => {
    expect(takes("helpdesk")).toBe(true);
    expect(takes(undefined)).toBe(true);
    expect(takes("Help desk")).toBe(false);
    expect(takes("")).toBe(false);
  });
});
