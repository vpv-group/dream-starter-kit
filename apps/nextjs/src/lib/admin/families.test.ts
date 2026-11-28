import { describe, expect, it } from "vitest";

import { FAMILIES, isFamilyMemberActive, NAV_EXTRA_PATHS } from "./families";

describe("admin families", () => {
  it("marks a member active on its list and the pages under it", () => {
    const [categories, tagGroups] = FAMILIES.taxonomy;
    expect(isFamilyMemberActive(categories, "/collections/categories")).toBe(
      true,
    );
    expect(isFamilyMemberActive(categories, "/collections/categories/4")).toBe(
      true,
    );
    expect(isFamilyMemberActive(categories, "/collections/tag-groups")).toBe(
      false,
    );
    // A longer slug that merely starts the same isn't a match.
    expect(
      isFamilyMemberActive(tagGroups, "/collections/tag-groups-archive"),
    ).toBe(false);
  });

  it("has at least two members per family, each with its own path", () => {
    for (const members of Object.values(FAMILIES)) {
      expect(members.length).toBeGreaterThanOrEqual(2);
      expect(new Set(members.map((m) => m.path)).size).toBe(members.length);
    }
  });

  it("keeps the sidebar link active on a family's custom view", () => {
    // Navigation's second tab is a custom view, not a collection page.
    const appTab = FAMILIES.navigation[1];
    expect(NAV_EXTRA_PATHS["nav-items"]).toContain(appTab.path);
  });
});
