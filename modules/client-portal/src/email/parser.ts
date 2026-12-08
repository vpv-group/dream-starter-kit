/**
 * Reply-by-email parsing (pure; unit-tested). Ported from one-portal's
 * email parser with the problems in its EMAIL_PARSER_BUGS.md fixed:
 *
 * - separators match at the start of the text as well as after a newline
 *   (bug 1), and no pattern uses the `g` flag, so `.index` works (bug 2);
 * - only explicit markers end a message: quote headers ("On … wrote:",
 *   "-----Original Message-----", Outlook's From/Sent block, "> " lines) and
 *   signature delimiters ("-- ", "Sent from my …"). Name, phone, URL and
 *   e-mail heuristics are gone: they cut real replies short (bug 4);
 * - output is plain text. Nothing is rendered as HTML, so there is no
 *   sanitizer to get wrong (bugs 6–8).
 */

const QUOTE_HEADERS: RegExp[] = [
  // Gmail / Apple Mail: "On Mon, 5 Dec 2026 at 10:00, Ada <a@b.c> wrote:"
  // (often wrapped onto two lines).
  /(?:^|\n)[ \t]*On [^\n]{4,200}?(?:\n[^\n]{0,200}?)?wrote:[ \t]*(?:\n|$)/i,
  // Outlook desktop.
  /(?:^|\n)[ \t]*-{2,}\s*Original Message\s*-{2,}/i,
  // Outlook / Exchange header block: From: … then Sent:/Date:/To:/Subject:.
  /(?:^|\n)[ \t]*\*?From:\*?[^\n]*\n[ \t]*\*?(?:Sent|Date|To|Subject):/i,
  // Outlook's long underscore rule before the header block.
  /(?:^|\n)[ \t]*_{20,}[ \t]*(?:\n|$)/,
  // The first quoted line.
  /(?:^|\n)[ \t]*>/,
];

const SIGNATURE_MARKERS: RegExp[] = [
  // RFC 3676 signature delimiter ("-- " on its own line; tolerate "--").
  /(?:^|\n)--[ \t]?(?:\n|$)/,
  /(?:^|\n)[ \t]*Sent from my [^\n]{1,40}(?:\n|$)/i,
  /(?:^|\n)[ \t]*Sent from (?:Mail|Outlook|Yahoo Mail) for [^\n]{1,40}(?:\n|$)/i,
  /(?:^|\n)[ \t]*Get Outlook for (?:iOS|Android)[^\n]*(?:\n|$)/i,
];

function firstIndex(text: string, patterns: RegExp[]): number {
  let earliest = text.length;
  for (const p of patterns) {
    const m = p.exec(text);
    if (m && m.index < earliest) earliest = m.index;
  }
  return earliest;
}

/** CRLF → LF, non-breaking spaces → spaces, trailing spaces trimmed. */
export function normalizeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n");
}

/**
 * The new part of a reply: everything before the quoted history, without
 * the signature. Falls back to the whole (normalized) text when stripping
 * would leave nothing — better a long comment than a lost one.
 */
export function stripQuotedReply(body: string | null | undefined): string {
  if (!body) return "";
  const text = normalizeText(body);
  let latest = text.slice(0, firstIndex(text, QUOTE_HEADERS));
  latest = latest.slice(0, firstIndex(latest, SIGNATURE_MARKERS));
  latest = latest.replace(/\n{3,}/g, "\n\n").trim();
  return latest || text.trim();
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/**
 * Plain text from an HTML body (for providers that send no text part).
 * Block elements become line breaks; tags are dropped; entities decoded.
 */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  return normalizeText(
    html
      .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/gi, "\n> \n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
        if (e.startsWith("#x") || e.startsWith("#X"))
          return String.fromCodePoint(parseInt(e.slice(2), 16));
        if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
        return ENTITIES[e.toLowerCase()] ?? m;
      }),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** "Ada Lovelace <ada@example.com>" → { name, address } (lower-cased). */
export function parseAddress(value: string | null | undefined): {
  name: string | null;
  address: string;
} {
  const v = (value ?? "").trim();
  const m = /^(?:"?([^"<]*?)"?\s*)?<([^>]+)>$/.exec(v);
  if (m)
    return {
      name: m[1]?.trim() ? m[1].trim() : null,
      address: (m[2] ?? "").trim().toLowerCase(),
    };
  return { name: null, address: v.toLowerCase() };
}

/** All addresses from a comma-separated header ("a@x, B <b@y>"). */
export function parseAddressList(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((part) => parseAddress(part).address)
    .filter((a) => a.includes("@"));
}
