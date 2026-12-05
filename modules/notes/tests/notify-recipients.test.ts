import { describe, expect, it } from "vitest";

import {
  commentCreatedRecipients,
  noteSharedRecipients,
} from "../src/server/notify-recipients";

describe("commentCreatedRecipients", () => {
  it("drops the commenter and dedupes", () => {
    expect(
      commentCreatedRecipients(
        ["a", "b", "b", "c"],
        "b",
      ),
    ).toEqual(["a", "c"]);
  });

  it("keeps the author when they did not comment", () => {
    expect(commentCreatedRecipients(["author", "other"], "other")).toEqual([
      "author",
    ]);
  });
});

describe("noteSharedRecipients", () => {
  it("notifies workspace members except the sharer", () => {
    expect(noteSharedRecipients(["u1", "u2", "u3"], "u2")).toEqual([
      "u1",
      "u3",
    ]);
  });
});