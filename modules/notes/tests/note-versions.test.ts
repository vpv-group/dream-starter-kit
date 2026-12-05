import { describe, expect, it } from "vitest";

import {
  formatVersionWhen,
  groupNoteVersions,
  type NoteVersionRow,
} from "../src/hooks/use-note-versions";

function ver(
  partial: Partial<NoteVersionRow> & Pick<NoteVersionRow, "id" | "created_at">,
): NoteVersionRow {
  return {
    note_id: "n1",
    workspace_id: "w1",
    title: "T",
    content: [],
    icon: null,
    cover_url: null,
    created_by: "u1",
    bookmarked: false,
    locked: false,
    ...partial,
  };
}

describe("groupNoteVersions", () => {
  it("buckets by 1 minute", () => {
    const a = ver({
      id: "a",
      created_at: "2026-12-05T20:00:10.000Z",
      created_by: "u1",
    });
    const b = ver({
      id: "b",
      created_at: "2026-12-05T20:00:40.000Z",
      created_by: "u2",
    });
    const c = ver({
      id: "c",
      created_at: "2026-12-05T20:02:00.000Z",
      created_by: "u1",
    });
    const groups = groupNoteVersions([c, b, a], "1m");
    expect(groups).toHaveLength(2);
    expect(groups[0]!.id).toBe("c");
    expect(groups[1]!.authorIds.sort()).toEqual(["u1", "u2"]);
    expect(groups[1]!.versionIds).toEqual(["b", "a"]);
  });

  it("filters bookmarks", () => {
    const groups = groupNoteVersions(
      [
        ver({ id: "a", created_at: "2026-12-05T20:00:00.000Z", bookmarked: true }),
        ver({ id: "b", created_at: "2026-12-05T19:00:00.000Z" }),
      ],
      "bookmarks",
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]!.id).toBe("a");
  });
});

describe("formatVersionWhen", () => {
  it("uses Today for the same calendar day", () => {
    const now = new Date("2026-12-05T22:00:00");
    const label = formatVersionWhen("2026-12-05T14:07:00", now);
    expect(label.startsWith("Today at")).toBe(true);
  });
});
