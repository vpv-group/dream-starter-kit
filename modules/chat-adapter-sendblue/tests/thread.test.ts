import { SendblueAdapter } from "chat-adapter-sendblue";
import { describe, expect, it } from "vitest";

import { isGroupThread } from "../src/server/thread";

// The real adapter's thread ids, so a change to their format fails here.
const adapter = new SendblueAdapter({
  apiKey: "key",
  apiSecret: "secret",
  defaultFromNumber: "+15550000000",
});

describe("isGroupThread", () => {
  it("is false for a 1:1 text", () => {
    const id = adapter.encodeThreadId({
      fromNumber: "+15550000000",
      contactNumber: "+15551112222",
    });
    expect(isGroupThread(adapter, id)).toBe(false);
  });

  it("is true for a group iMessage", () => {
    const id = adapter.encodeThreadId({
      fromNumber: "+15550000000",
      groupId: "group-1",
    });
    expect(isGroupThread(adapter, id)).toBe(true);
  });

  it("counts a thread it can't read as a group", () => {
    expect(isGroupThread(adapter, "not-a-sendblue-thread")).toBe(true);
  });
});
