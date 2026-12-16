import { describe, expect, it } from "vitest";

import {
  asCode,
  CODE_TTL_MS,
  codeMatches,
  createLinkCode,
  createPendingToolCall,
  generateCode,
  hashCode,
  newSalt,
  redeemLinkCode,
  redeemPendingToolCall,
  summarizeCall,
} from "../src/server/channel-codes";
import { fakeDb } from "./fake-db";

/* Link and confirmation codes for channel chats. */

const T0 = new Date("2026-12-16T12:00:00Z");
const later = (ms: number) => new Date(T0.getTime() + ms);

describe("codes", () => {
  it("are six digits", () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });

  it("are stored only as a salted hash that matches the code alone", () => {
    const salt = newSalt();
    const hash = hashCode("482913", salt);
    expect(hash).not.toContain("482913");
    expect(codeMatches("482913", salt, hash)).toBe(true);
    expect(codeMatches("482914", salt, hash)).toBe(false);
    expect(codeMatches("482913", newSalt(), hash)).toBe(false);
  });

  it("are recognized only when the whole message is one", () => {
    expect(asCode(" 482913\n")).toBe("482913");
    expect(asCode("482913 please")).toBeNull();
    expect(asCode("12345")).toBeNull();
    expect(asCode("1234567")).toBeNull();
  });

  it("summarize a call on one short line", () => {
    expect(summarizeCall("site_publish", {})).toBe("site_publish");
    expect(summarizeCall("site_rename", { name: "x" })).toBe(
      'site_rename {"name":"x"}',
    );
    const long = summarizeCall("t", { v: "y".repeat(500) });
    expect(long.length).toBe(160);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("link codes", () => {
  const who = {
    channel: "sms-sendblue",
    contactKey: "+15550001",
    userId: "u1",
  };

  it("verify the contact they were made for, once", async () => {
    const db = fakeDb();
    const { code } = await createLinkCode(db.client as never, who, T0);
    const row = db.rows("mod_chat_channel_codes")[0];
    expect(JSON.stringify(row)).not.toContain(code);

    const from = { channel: who.channel, contactKey: who.contactKey, code };
    expect(await redeemLinkCode(db.client as never, from, later(1000))).toEqual(
      { userId: "u1" },
    );
    expect(
      await redeemLinkCode(db.client as never, from, later(2000)),
    ).toBeNull();
  });

  it("don't work from another contact, with a wrong code, or after 10 minutes", async () => {
    const db = fakeDb();
    const { code } = await createLinkCode(db.client as never, who, T0);
    const wrong = code === "000000" ? "000001" : "000000";
    expect(
      await redeemLinkCode(
        db.client as never,
        { channel: who.channel, contactKey: "+15559999", code },
        later(1000),
      ),
    ).toBeNull();
    expect(
      await redeemLinkCode(
        db.client as never,
        { channel: who.channel, contactKey: who.contactKey, code: wrong },
        later(1000),
      ),
    ).toBeNull();
    expect(
      await redeemLinkCode(
        db.client as never,
        { channel: who.channel, contactKey: who.contactKey, code },
        later(CODE_TTL_MS + 1),
      ),
    ).toBeNull();
  });

  it("replace the person's earlier code for the same contact", async () => {
    const db = fakeDb();
    const first = await createLinkCode(db.client as never, who, T0);
    const second = await createLinkCode(db.client as never, who, later(1000));
    const at = later(2000);
    const base = { channel: who.channel, contactKey: who.contactKey };
    if (first.code !== second.code) {
      expect(
        await redeemLinkCode(
          db.client as never,
          { ...base, code: first.code },
          at,
        ),
      ).toBeNull();
    }
    expect(
      await redeemLinkCode(
        db.client as never,
        { ...base, code: second.code },
        at,
      ),
    ).toEqual({ userId: "u1" });
  });
});

describe("confirmation codes", () => {
  const call = {
    threadId: "t1",
    channel: "sms-sendblue",
    contactKey: "+15550001",
    userId: "u1",
    provider: "sites",
    toolName: "site_publish",
    input: { siteId: "s1" },
    summary: 'site_publish {"siteId":"s1"}',
  };

  it("give back the held call once, for its owner only", async () => {
    const db = fakeDb();
    const { code } = await createPendingToolCall(db.client as never, call, T0);
    expect(
      JSON.stringify(db.rows("mod_chat_pending_tool_calls")),
    ).not.toContain(`"${code}"`);
    const reply = {
      channel: call.channel,
      contactKey: call.contactKey,
      code,
    };
    expect(
      await redeemPendingToolCall(
        db.client as never,
        { ...reply, userId: "someone-else" },
        later(1000),
      ),
    ).toBeNull();
    const got = await redeemPendingToolCall(
      db.client as never,
      { ...reply, userId: "u1" },
      later(1000),
    );
    expect(got).toMatchObject({
      provider: "sites",
      toolName: "site_publish",
      input: { siteId: "s1" },
    });
    expect(
      await redeemPendingToolCall(
        db.client as never,
        { ...reply, userId: "u1" },
        later(2000),
      ),
    ).toBeNull();
  });

  it("expire after 10 minutes", async () => {
    const db = fakeDb();
    const { code } = await createPendingToolCall(db.client as never, call, T0);
    expect(
      await redeemPendingToolCall(
        db.client as never,
        {
          channel: call.channel,
          contactKey: call.contactKey,
          userId: "u1",
          code,
        },
        later(CODE_TTL_MS + 1),
      ),
    ).toBeNull();
  });
});
