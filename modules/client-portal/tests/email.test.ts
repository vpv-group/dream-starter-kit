import { describe, expect, it } from "vitest";

import { generic, mailgun, postmark, sendgrid } from "../src/email/inbound";
import {
  htmlToText,
  parseAddress,
  parseAddressList,
  stripQuotedReply,
} from "../src/email/parser";

describe("stripQuotedReply (one-portal EMAIL_PARSER_BUGS.md, fixed)", () => {
  it("cuts Gmail-style quotes, even wrapped over two lines (bug 1)", () => {
    expect(
      stripQuotedReply(
        "Thanks, that worked!\n\nOn Mon, Nov 24, 2026 at 10:00 AM Ada Support <help@x.com>\nwrote:\n> Try restarting it.",
      ),
    ).toBe("Thanks, that worked!");
  });

  it("finds separators at the very start of the text (bug 1)", () => {
    expect(stripQuotedReply("> quoted only\n> more")).toBe(
      "> quoted only\n> more",
    );
    expect(stripQuotedReply("Reply\n-----Original Message-----\nFrom: x")).toBe(
      "Reply",
    );
  });

  it("handles Outlook header blocks and rules", () => {
    expect(
      stripQuotedReply(
        "New info here.\r\n\r\nFrom: Support <s@x.com>\r\nSent: Monday\r\nTo: me\r\nSubject: Re: hi\r\n\r\nold",
      ),
    ).toBe("New info here.");
    expect(stripQuotedReply(`Short answer\n${"_".repeat(32)}\nFrom: x`)).toBe(
      "Short answer",
    );
  });

  it("removes explicit signatures only — not names, URLs or emails (bug 4)", () => {
    expect(
      stripQuotedReply(
        "See https://example.com/docs and email bob@example.com.\nAda Lovelace\nCEO",
      ),
    ).toBe(
      "See https://example.com/docs and email bob@example.com.\nAda Lovelace\nCEO",
    );
    expect(stripQuotedReply("Fixed, thanks.\n-- \nAda\n+1 555 0100")).toBe(
      "Fixed, thanks.",
    );
    expect(stripQuotedReply("Done.\n\nSent from my iPhone")).toBe("Done.");
  });

  it("never loses a message to over-stripping", () => {
    expect(stripQuotedReply("On second thought, please cancel.")).toBe(
      "On second thought, please cancel.",
    );
    expect(stripQuotedReply("")).toBe("");
  });
});

describe("htmlToText and addresses", () => {
  it("turns HTML into plain text without rendering anything", () => {
    expect(
      htmlToText(
        "<p>Hi&nbsp;there</p><p>Line 2<br>Line 3</p><script>alert(1)</script>",
      ),
    ).toBe("Hi there\nLine 2\nLine 3");
  });
  it("parses names and lists", () => {
    expect(parseAddress('"Ada L." <Ada@Example.com>')).toEqual({
      name: "Ada L.",
      address: "ada@example.com",
    });
    expect(parseAddressList('a@x.com, "B, C" <b@y.com>')).toEqual([
      "a@x.com",
      "b@y.com",
    ]);
  });
});

describe("inbound parsers", () => {
  const to =
    "support+c.11111111-2222-3333-4444-555555555555.0123456789abcdef@reply.test";

  it("postmark: prefers StrippedTextReply and the Message-ID header", () => {
    const e = postmark({
      MessageID: "pm-1",
      FromFull: { Email: "Ada@a.test", Name: "Ada" },
      ToFull: [{ Email: to }],
      Subject: "Re: [#00001000] Printer",
      TextBody: "Works!\n\nOn Mon, X wrote:\n> old",
      StrippedTextReply: "Works!",
      Headers: [{ Name: "Message-ID", Value: "<abc@mail.test>" }],
    });
    expect(e).toMatchObject({
      provider: "postmark",
      messageId: "<abc@mail.test>",
      from: "ada@a.test",
      fromName: "Ada",
      to: [to],
      text: "Works!",
    });
  });

  it("sendgrid: envelope recipients, headers and stripping", () => {
    const e = sendgrid({
      from: "Ada <ada@a.test>",
      to: to,
      envelope: JSON.stringify({ to: [to], from: "ada@a.test" }),
      subject: "Re: hi",
      text: "Thanks\n> quoted",
      headers: "Received: x\nMessage-ID: <sg@mail.test>\nSubject: Re: hi",
    });
    expect(e).toMatchObject({
      messageId: "<sg@mail.test>",
      from: "ada@a.test",
      to: [to],
      text: "Thanks",
    });
  });

  it("mailgun and generic", () => {
    expect(
      mailgun({
        sender: "ada@a.test",
        recipient: to,
        subject: "s",
        "body-plain": "Hi\n> q",
        "stripped-text": "Hi",
        "Message-Id": "<mg@x>",
      }),
    ).toMatchObject({
      text: "Hi",
      messageId: "<mg@x>",
    });
    expect(
      generic({
        messageId: "<g@x>",
        from: "ada@a.test",
        to: [to],
        subject: "s",
        html: "<p>Hello</p>",
      }),
    ).toMatchObject({
      text: "Hello",
      to: [to],
    });
  });

  it("rejects a payload without a sender", () => {
    expect(generic({ to: [to], text: "x" })).toBeNull();
  });
});
