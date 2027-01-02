/**
 * A small Markdown reader for the native chat: the handful of things a model
 * writes in an answer (paragraphs, headings, lists, tables, quotes, code,
 * formulas, bold, italic, links). Pure and dependency-free, so it adds no native package; the
 * native screen draws the result with <Text>. Anything it does not know
 * stays as plain text. The web chat keeps its full renderer.
 */
export interface InlineSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  /** http(s) only; any other target stays plain text. */
  href?: string;
}

export type MarkdownBlock =
  | { type: "paragraph"; spans: InlineSpan[] }
  | { type: "heading"; level: 1 | 2 | 3; spans: InlineSpan[] }
  | { type: "list"; ordered: boolean; items: InlineSpan[][] }
  | { type: "quote"; spans: InlineSpan[] }
  | { type: "table"; header: InlineSpan[][]; rows: InlineSpan[][][] }
  | { type: "rule" }
  /** `$$ … $$`, drawn by KaTeX. */
  | { type: "math"; text: string }
  /** `open`: the closing fence hasn't arrived yet. */
  | { type: "code"; text: string; language: string; open: boolean };

// Every part stops at the character that could start another match, so a long
// run of "[" or "[x](" is read in linear time (it runs on each streamed
// piece). A link's address may hold one level of parentheses.
const INLINE =
  /(`[^`\n]+`)|(~~[^~\n]+~~)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\s][^*\n]*\*)|(\[[^[\]\n]+\]\((?:[^()\s]|\([^()\s]*\))+\))/g;

export function parseInline(text: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const token = match[0];
    const at = match.index;
    if (at > last) spans.push({ text: text.slice(last, at) });
    if (token.startsWith("`")) {
      spans.push({ text: token.slice(1, -1), code: true });
    } else if (token.startsWith("~~")) {
      spans.push({ text: token.slice(2, -2), strike: true });
    } else if (token.startsWith("**") || token.startsWith("__")) {
      spans.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith("*")) {
      spans.push({ text: token.slice(1, -1), italic: true });
    } else {
      const close = token.indexOf("](");
      const label = token.slice(1, close);
      const href = token.slice(close + 2, -1);
      spans.push(
        /^https?:\/\//i.test(href) ? { text: label, href } : { text: label },
      );
    }
    last = at + token.length;
  }
  if (last < text.length) spans.push({ text: text.slice(last) });
  return spans;
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const FENCE = /^\s*```\s*([\w+#.-]*)/;
const QUOTE = /^\s*>\s?(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const TABLE_LINE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const MATH = "$$";

/** A table row's cells; `\\|` is a bar inside a cell. */
function cells(line: string): InlineSpan[][] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => parseInline(cell.trim().replaceAll("\\|", "|")));
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length === 0) return;
    blocks.push({
      type: "paragraph",
      spans: parseInline(paragraph.join("\n")),
    });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const code: string[] = [];
      i++;
      // An unclosed fence (an answer still streaming) runs to the end.
      while (i < lines.length && !FENCE.test(lines[i] ?? "")) {
        code.push(lines[i] ?? "");
        i++;
      }
      blocks.push({
        type: "code",
        text: code.join("\n"),
        language: fence[1] ?? "",
        open: i >= lines.length,
      });
      continue;
    }
    if (line.trim().startsWith(MATH)) {
      // On one line, or from "$$" to the next "$$". While the end is still to
      // come it stays as text, so a half-written formula isn't drawn.
      const first = line.trim().slice(MATH.length);
      const oneLine = first.length > MATH.length && first.endsWith(MATH);
      const end = oneLine
        ? i
        : lines.findIndex((l, n) => n > i && l.trim().endsWith(MATH));
      if (oneLine || end > i) {
        flush();
        const body = oneLine
          ? first.slice(0, -MATH.length)
          : [first, ...lines.slice(i + 1, end), lines[end] ?? ""]
              .join("\n")
              .trimEnd()
              .slice(0, -MATH.length);
        blocks.push({ type: "math", text: body.trim() });
        i = end;
        continue;
      }
    }
    if (RULE.test(line)) {
      flush();
      blocks.push({ type: "rule" });
      continue;
    }
    if (line.includes("|") && TABLE_LINE.test(lines[i + 1] ?? "")) {
      const header = cells(line);
      if (header.length > 1 && cells(lines[i + 1] ?? "").length > 1) {
        flush();
        const rows: InlineSpan[][][] = [];
        i += 2;
        while (i < lines.length && lines[i]?.includes("|")) {
          const row = cells(lines[i] ?? "");
          rows.push(header.map((_, n) => row[n] ?? []));
          i++;
        }
        i--;
        blocks.push({ type: "table", header, rows });
        continue;
      }
    }
    const quote = QUOTE.exec(line);
    if (quote) {
      flush();
      const said = [quote[1] ?? ""];
      while (QUOTE.test(lines[i + 1] ?? "")) {
        i++;
        said.push(QUOTE.exec(lines[i] ?? "")?.[1] ?? "");
      }
      blocks.push({ type: "quote", spans: parseInline(said.join("\n")) });
      continue;
    }
    if (line.trim() === "") {
      flush();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const depth = (heading[1] ?? "#").length;
      blocks.push({
        type: "heading",
        level: depth === 1 ? 1 : depth === 2 ? 2 : 3,
        spans: parseInline(heading[2] ?? ""),
      });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      flush();
      const ordered = numbered !== null;
      const previous = blocks[blocks.length - 1];
      const spans = parseInline(item[1] ?? "");
      if (previous?.type === "list" && previous.ordered === ordered) {
        previous.items.push(spans);
      } else {
        blocks.push({ type: "list", ordered, items: [spans] });
      }
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}
