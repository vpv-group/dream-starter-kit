import { describe, expect, it } from "vitest";

import {
  TRANSLATE_LANGUAGES,
  translateLanguageLabel,
} from "../src/web/translate-languages";

describe("translate languages", () => {
  it("includes Dutch and Portuguese variants from the Notion-style list", () => {
    const labels = TRANSLATE_LANGUAGES.map((l) => l.label);
    expect(labels).toContain("Dutch");
    expect(labels).toContain("Portuguese (Brazil)");
    expect(labels).toContain("Chinese (Traditional)");
  });

  it("resolves labels by id", () => {
    expect(translateLanguageLabel("nl")).toBe("Dutch");
    expect(translateLanguageLabel("unknown")).toBe("unknown");
  });
});
