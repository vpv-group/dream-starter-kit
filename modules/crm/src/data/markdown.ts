/**
 * A deliberately small Markdown subset for notes: headings (#, ##, ###),
 * bullet and numbered lists, paragraphs, **bold**, *italic*, `code` and
 * [links](https://…). It produces a plain node tree — never HTML strings — so
 * note bodies can't inject markup. Links are limited to http(s) and mailto.
 */

export type Inline =
  | { t: "text"; v: string }
  | { t: "strong"; c: Inline[] }
  | { t: "em"; c: Inline[] }
  | { t: "code"; v: string }
  | { t: "link"; href: string; c: Inline[] };

export type Block =
  | { t: "h"; level: 1 | 2 | 3; c: Inline[] }
  | { t: "p"; c: Inline[] }
  | { t: "ul"; items: Inline[][] }
  | { t: "ol"; items: Inline[][] };

export function safeHref(href: string): string | null {
  const h = href.trim();
  return /^(https?:\/\/|mailto:)/i.test(h) ? h : null;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let i = 0;
  let text = "";
  const flush = () => {
    if (text) out.push({ t: "text", v: text });
    text = "";
  };
  while (i < src.length) {
    const rest = src.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^`([^`]+)`/.exec(rest))) {
      flush();
      out.push({ t: "code", v: m[1] ?? "" });
      i += m[0].length;
    } else if ((m = /^\*\*(.+?)\*\*/.exec(rest))) {
      flush();
      out.push({ t: "strong", c: parseInline(m[1] ?? "") });
      i += m[0].length;
    } else if (
      (m = /^\*(?!\s)(.+?)\*/.exec(rest)) ??
      (m = /^_(?!\s)(.+?)_/.exec(rest))
    ) {
      flush();
      out.push({ t: "em", c: parseInline(m[1] ?? "") });
      i += m[0].length;
    } else if ((m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest))) {
      flush();
      const href = safeHref(m[2] ?? "");
      if (href) out.push({ t: "link", href, c: parseInline(m[1] ?? "") });
      else out.push({ t: "text", v: m[0] });
      i += m[0].length;
    } else {
      text += src[i];
      i++;
    }
  }
  flush();
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  let para: string[] = [];
  let list: { t: "ul" | "ol"; items: Inline[][] } | null = null;
  const endPara = () => {
    if (para.length) blocks.push({ t: "p", c: parseInline(para.join(" ")) });
    para = [];
  };
  const endList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m: RegExpExecArray | null;
    if (!line.trim()) {
      endPara();
      endList();
    } else if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
      endPara();
      endList();
      blocks.push({
        t: "h",
        level: (m[1]?.length ?? 1) as 1 | 2 | 3,
        c: parseInline(m[2] ?? ""),
      });
    } else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) {
      endPara();
      if (list?.t !== "ul") {
        endList();
        list = { t: "ul", items: [] };
      }
      list.items.push(parseInline(m[1] ?? ""));
    } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
      endPara();
      if (list?.t !== "ol") {
        endList();
        list = { t: "ol", items: [] };
      }
      list.items.push(parseInline(m[1] ?? ""));
    } else {
      endList();
      para.push(line.trim());
    }
  }
  endPara();
  endList();
  return blocks;
}

/** Plain-text preview (first ~n characters, Markdown stripped). */
export function markdownPreview(
  src: string | null | undefined,
  n = 140,
): string {
  const text = (src ?? "")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^\s*([-*]|\d+[.)])\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > n ? `${text.slice(0, n - 1)}…` : text;
}
