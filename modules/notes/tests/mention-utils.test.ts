import { describe, expect, it } from "vitest";

import {
  extractMentionUserIds,
  mergeMentionRecipients,
  plateValueToPlainText,
} from "../src/mention-utils";

describe("extractMentionUserIds", () => {
  it("collects unique mention keys", () => {
    const rich = [
      {
        type: "p",
        children: [
          { text: "Hey " },
          {
            type: "mention",
            key: "u1",
            value: "Ada",
            children: [{ text: "" }],
          },
          { text: " and " },
          {
            type: "mention",
            key: "u2",
            value: "Bob",
            children: [{ text: "" }],
          },
          { text: " / " },
          {
            type: "mention",
            key: "u1",
            value: "Ada",
            children: [{ text: "" }],
          },
        ],
      },
    ];
    expect(extractMentionUserIds(rich)).toEqual(["u1", "u2"]);
  });

  it("returns empty for plain text", () => {
    expect(
      extractMentionUserIds([{ type: "p", children: [{ text: "hi" }] }]),
    ).toEqual([]);
  });
});

describe("plateValueToPlainText", () => {
  it("renders mentions as @Name", () => {
    const rich = [
      {
        type: "p",
        children: [
          { text: "Ping " },
          {
            type: "mention",
            key: "u1",
            value: "Colleague",
            children: [{ text: "" }],
          },
        ],
      },
    ];
    expect(plateValueToPlainText(rich)).toBe("Ping @Colleague");
  });
});

describe("mergeMentionRecipients", () => {
  it("adds mentions and drops the actor", () => {
    expect(
      mergeMentionRecipients(["author"], ["actor", "colleague"], "actor"),
    ).toEqual(["author", "colleague"]);
  });
});
