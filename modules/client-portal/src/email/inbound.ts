/**
 * Inbound email (reply by email) — provider payloads → one shape (pure;
 * unit-tested). The inbound route verifies the webhook, picks the parser by
 * `?provider=`, strips quoted history and hands the result to
 * mod_client_portal_apply_inbound_email, which routes it by the signed
 * reply address (docs/EMAIL.md).
 *
 * Add a provider: write a parser returning InboundEmail and register it in
 * INBOUND_PARSERS.
 */
import {
  htmlToText,
  parseAddress,
  parseAddressList,
  stripQuotedReply,
} from "./parser";

export interface InboundEmail {
  provider: string;
  /** RFC 5322 Message-ID (dedupe key). */
  messageId: string;
  from: string;
  fromName: string | null;
  /** Every recipient (To, Cc, envelope) — the reply address is among them. */
  to: string[];
  subject: string;
  /** The new part of the message (quoted history and signature removed). */
  text: string;
  /** The whole plain-text body, kept on the CRM email record. */
  fullText: string;
}

export type InboundBody = Record<string, unknown>;
export type InboundParser = (body: InboundBody) => InboundEmail | null;

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function headerValue(raw: string, name: string): string {
  const m = new RegExp(`^${name}:[ \\t]*(.+(?:\\r?\\n[ \\t].+)*)`, "im").exec(
    raw,
  );
  return m?.[1]?.replace(/\r?\n[ \t]+/g, " ").trim() ?? "";
}

function finish(
  provider: string,
  e: {
    messageId: string;
    from: string;
    to: string[];
    subject: string;
    text: string;
    html: string;
    stripped?: string;
  },
): InboundEmail | null {
  const from = parseAddress(e.from);
  if (!from.address.includes("@")) return null;
  const full = e.text.trim() ? e.text : htmlToText(e.html);
  const text = e.stripped?.trim() ? e.stripped.trim() : stripQuotedReply(full);
  return {
    provider,
    messageId:
      e.messageId.trim() ||
      `${provider}:${from.address}:${e.subject}:${full.length}`,
    from: from.address,
    fromName: from.name,
    to: [...new Set(e.to.map((a) => a.toLowerCase()))],
    subject: e.subject.trim(),
    text,
    fullText: full.trim(),
  };
}

/** Postmark inbound webhook (JSON). */
export const postmark: InboundParser = (b) => {
  const headers = Array.isArray(b.Headers)
    ? (b.Headers as { Name?: string; Value?: string }[])
    : [];
  const header = (n: string) =>
    headers.find((h) => h.Name?.toLowerCase() === n.toLowerCase())?.Value ?? "";
  const full = (list: unknown) =>
    Array.isArray(list)
      ? (list as { Email?: string }[]).map((x) => str(x.Email)).filter(Boolean)
      : [];
  return finish("postmark", {
    messageId: header("Message-ID") || str(b.MessageID),
    from:
      b.FromFull && typeof b.FromFull === "object"
        ? `${str((b.FromFull as { Name?: string }).Name)} <${str((b.FromFull as { Email?: string }).Email)}>`
        : str(b.From),
    to: [
      ...full(b.ToFull),
      ...full(b.CcFull),
      ...parseAddressList(str(b.OriginalRecipient)),
      ...parseAddressList(str(b.To)),
    ],
    subject: str(b.Subject),
    text: str(b.TextBody),
    html: str(b.HtmlBody),
    stripped: str(b.StrippedTextReply),
  });
};

/** SendGrid Inbound Parse (multipart form fields). */
export const sendgrid: InboundParser = (b) => {
  let envelopeTo: string[] = [];
  try {
    const env = JSON.parse(str(b.envelope)) as { to?: string[] };
    envelopeTo = env.to ?? [];
  } catch {
    // no envelope
  }
  return finish("sendgrid", {
    messageId: headerValue(str(b.headers), "Message-ID"),
    from: str(b.from),
    to: [
      ...envelopeTo,
      ...parseAddressList(str(b.to)),
      ...parseAddressList(str(b.cc)),
    ],
    subject: str(b.subject),
    text: str(b.text),
    html: str(b.html),
  });
};

/** Mailgun routes (form fields). */
export const mailgun: InboundParser = (b) =>
  finish("mailgun", {
    messageId: str(b["Message-Id"]),
    from: str(b.from) || str(b.sender),
    to: [
      ...parseAddressList(str(b.recipient)),
      ...parseAddressList(str(b.To)),
      ...parseAddressList(str(b.Cc)),
    ],
    subject: str(b.subject),
    text: str(b["body-plain"]),
    html: str(b["body-html"]),
    stripped: str(b["stripped-text"]),
  });

/**
 * A generic JSON shape for relays you control (Cloudflare Email Workers,
 * SES → Lambda, …): { messageId, from, to: string | string[], subject, text, html }.
 */
export const generic: InboundParser = (b) =>
  finish("generic", {
    messageId: str(b.messageId),
    from: str(b.from),
    to: Array.isArray(b.to)
      ? (b.to as unknown[]).map(str)
      : parseAddressList(str(b.to)),
    subject: str(b.subject),
    text: str(b.text),
    html: str(b.html),
  });

export const INBOUND_PARSERS: Record<string, InboundParser> = {
  postmark,
  sendgrid,
  mailgun,
  generic,
};
