import { describe, expect, it } from "vitest";

import {
  asCode,
  cancelOutstandingCodes,
  CODE_TTL_MS,
  codeMatches,
  createLinkCode,
  createPendingToolCall,
  generateCode,
  hashCode,
  newSalt,
  recordWrongCode,
  redeemLinkCode,
  redeemPendingToolCall,
  summarizeCall,
  WRONG_CODE_LIMIT,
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

  it("are recognized behind a mention of the bot", () => {
    expect(asCode("@assistant 482913")).toBe("482913");
    expect(asCode("<@U0123ABC> 482913")).toBe("482913");
    expect(asCode("@assistant: 482913 ")).toBe("482913");
    expect(asCode("<@U0123ABC> @assistant 482913")).toBe("482913");
    expect(asCode("@assistant 482913 please")).toBeNull();
    expect(asCode("@assistant my code is 482913")).toBeNull();
    expect(asCode("@482913")).toBeNull();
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

describe("wrong codes", () => {
  const contact = { channel: "sms-sendblue", contactKey: "+15550001" };
  const call = {
    threadId: "t1",
    ...contact,
    userId: "u1",
    provider: "sites",
    toolName: "site_publish",
    input: {},
    summary: "site_publish",
  };

  it("cancel the contact's waiting codes at the limit, and after it", async () => {
    const db = fakeDb();
    const link = await createLinkCode(
      db.client as never,
      { ...contact, userId: "u1" },
      T0,
    );
    const held = await createPendingToolCall(db.client as never, call, T0);

    for (let i = 1; i < WRONG_CODE_LIMIT; i++) {
      expect(
        await recordWrongCode(db.client as never, contact, later(i * 1000)),
      ).toEqual({ canceled: false });
    }
    expect(
      db.rows("mod_chat_channel_codes").every((r) => r.used_at === null),
    ).toBe(true);

    const at = later(60_000);
    expect(await recordWrongCode(db.client as never, contact, at)).toEqual({
      canceled: true,
    });
    expect(
      await redeemLinkCode(
        db.client as never,
        { ...contact, code: link.code },
        at,
      ),
    ).toBeNull();
    expect(
      await redeemPendingToolCall(
        db.client as never,
        { ...contact, userId: "u1", code: held.code },
        at,
      ),
    ).toBeNull();

    // A new code made later that day goes with the next wrong one too.
    const again = await createLinkCode(
      db.client as never,
      { ...contact, userId: "u1" },
      at,
    );
    expect(await recordWrongCode(db.client as never, contact, at)).toEqual({
      canceled: true,
    });
    expect(
      await redeemLinkCode(
        db.client as never,
        { ...contact, code: again.code },
        at,
      ),
    ).toBeNull();
  });

  it("are counted per contact, per day", async () => {
    const db = fakeDb();
    const other = { ...contact, contactKey: "+15559999" };
    const theirs = await createLinkCode(
      db.client as never,
      { ...other, userId: "u2" },
      T0,
    );
    for (let i = 0; i < WRONG_CODE_LIMIT; i++) {
      await recordWrongCode(db.client as never, contact, T0);
    }
    // Someone else's codes are untouched, and their own count starts at one.
    expect(await recordWrongCode(db.client as never, other, T0)).toEqual({
      canceled: false,
    });
    expect(
      await redeemLinkCode(
        db.client as never,
        { ...other, code: theirs.code },
        later(1000),
      ),
    ).toEqual({ userId: "u2" });

    // The next day the first contact starts over.
    expect(
      await recordWrongCode(
        db.client as never,
        contact,
        later(24 * 60 * 60 * 1000),
      ),
    ).toEqual({ canceled: false });
  });

  it("cancel the waiting codes when the count can't be taken", async () => {
    const db = fakeDb();
    const link = await createLinkCode(
      db.client as never,
      { ...contact, userId: "u1" },
      T0,
    );
    const broken = {
      ...db.client,
      rpc: () =>
        Promise.resolve({ data: null, error: { message: "unavailable" } }),
    };
    expect(await recordWrongCode(broken as never, contact, T0)).toEqual({
      canceled: true,
    });
    expect(
      await redeemLinkCode(
        db.client as never,
        { ...contact, code: link.code },
        later(1000),
      ),
    ).toBeNull();
  });

  it("canceling leaves used codes and other contacts alone", async () => {
    const db = fakeDb();
    await createLinkCode(db.client as never, { ...contact, userId: "u1" }, T0);
    await createLinkCode(
      db.client as never,
      { ...contact, contactKey: "+15559999", userId: "u2" },
      T0,
    );
    await cancelOutstandingCodes(db.client as never, contact, later(1000));
    const rows = db.rows("mod_chat_channel_codes") as {
      contact_key: string;
      used_at: string | null;
    }[];
    expect(rows.find((r) => r.contact_key === "+15550001")?.used_at).toBe(
      later(1000).toISOString(),
    );
    expect(rows.find((r) => r.contact_key === "+15559999")?.used_at).toBeNull();
  });
});
