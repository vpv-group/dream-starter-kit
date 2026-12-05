import { describe, expect, it } from "vitest";

import { CHAT_MODELS, DEFAULT_AI_MODEL } from "@acme/config";

import { resolveNotesModelId } from "../src/server/ai-adapters/model";

describe("resolveNotesModelId", () => {
  it("returns DEFAULT_AI_MODEL when missing or blank", () => {
    expect(resolveNotesModelId()).toBe(DEFAULT_AI_MODEL);
    expect(resolveNotesModelId(null)).toBe(DEFAULT_AI_MODEL);
    expect(resolveNotesModelId("")).toBe(DEFAULT_AI_MODEL);
    expect(resolveNotesModelId("   ")).toBe(DEFAULT_AI_MODEL);
  });

  it("accepts catalog slugs", () => {
    for (const m of CHAT_MODELS) {
      expect(resolveNotesModelId(m.id)).toBe(m.id);
    }
  });

  it("rejects unknown slugs", () => {
    expect(resolveNotesModelId("openai/gpt-4o-mini")).toBe(DEFAULT_AI_MODEL);
    expect(resolveNotesModelId("not-a-model")).toBe(DEFAULT_AI_MODEL);
  });
});
