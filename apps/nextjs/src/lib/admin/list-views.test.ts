import type { CollectionConfig } from "payload";
import { describe, expect, it } from "vitest";

import {
  DRAFT_TYPES,
  GROUP_BY_COLLECTIONS,
  RETIRED_SEEDED_VIEWS,
  SAVED_VIEW_COLLECTIONS,
  SEEDED_VIEW_ACCESS,
  SEEDED_VIEWS,
  withListViews,
} from "./list-views";

const collection = (slug: string): CollectionConfig => ({
  slug,
  fields: [],
  admin: { useAsTitle: "title" },
});

describe("list views", () => {
  it("turns saved views and Group By on only where listed", () => {
    const users = withListViews(collection("users"));
    expect(users.enableQueryPresets).toBe(true);
    expect(users.admin?.groupBy).toBe(true);
    // The rest of its admin config is kept.
    expect(users.admin?.useAsTitle).toBe("title");

    const posts = withListViews(collection("posts"));
    expect(posts.enableQueryPresets).toBe(true);
    expect(posts.admin?.groupBy).toBeUndefined();

    const untouched = collection("kit-modules");
    expect(withListViews(untouched)).toBe(untouched);
  });

  it("only groups lists that also have saved views", () => {
    for (const slug of GROUP_BY_COLLECTIONS) {
      expect(SAVED_VIEW_COLLECTIONS).toContain(slug);
    }
  });

  it("seeds each view once per list, on a list that has saved views", () => {
    const keys = SEEDED_VIEWS.map((v) => `${v.collection}:${v.title}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const view of SEEDED_VIEWS) {
      expect(SAVED_VIEW_COLLECTIONS).toContain(view.collection);
      expect(Object.keys(view.where).length).toBeGreaterThan(0);
    }
    expect(keys).toContain("users:Staff");
    expect(keys).toContain("reports:Open");
    expect(keys).toContain("posts:Drafts");
  });

  it("filters on drafts only where the collection has them", () => {
    const draftViews = SEEDED_VIEWS.filter((v) =>
      JSON.stringify(v.where).includes("_status"),
    );
    for (const view of draftViews) {
      expect(DRAFT_TYPES as readonly string[]).toContain(view.collection);
    }
    // Audio and Photos have no drafts; their old "Drafts" views are removed.
    for (const retired of RETIRED_SEEDED_VIEWS) {
      expect(
        SEEDED_VIEWS.some(
          (v) =>
            v.collection === retired.collection && v.title === retired.title,
        ),
      ).toBe(false);
    }
  });

  it("shares seeded views with all staff and leaves changes to admins", () => {
    expect(SEEDED_VIEW_ACCESS).toEqual({
      read: { constraint: "everyone" },
      update: { constraint: "admins" },
      delete: { constraint: "admins" },
    });
  });
});
