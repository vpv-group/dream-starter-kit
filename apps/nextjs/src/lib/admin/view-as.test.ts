import { describe, expect, it } from "vitest";

import { countFavorites } from "./view-as";

describe("countFavorites", () => {
  it("counts saved items per collection, most first", () => {
    expect(
      countFavorites([
        { collection: "videos" },
        { collection: "posts" },
        { collection: "posts" },
        { collection: "audio" },
      ]),
    ).toEqual({
      total: 4,
      byCollection: [
        { collection: "posts", count: 2 },
        { collection: "audio", count: 1 },
        { collection: "videos", count: 1 },
      ],
    });
  });

  it("is empty for no favorites", () => {
    expect(countFavorites([])).toEqual({ total: 0, byCollection: [] });
  });
});
