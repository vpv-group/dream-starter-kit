/**
 * Pure helpers for the chat's knowledge index (no DB, no AI calls — unit
 * tested in text.test.ts): turn a CMS document into plain text, split it into
 * passages, decide what a viewer may see, and write the prompt block.
 */

export type AccessLevel = "public" | "members" | "premium";

export interface Viewer {
  isPremium: boolean;
  isLoggedIn: boolean;
}

export interface Passage {
  collection: string;
  docId: string;
  title: string;
  url: string | null;
  accessLevel: AccessLevel;
  content: string;
  similarity: number;
}

/** Minimal shape of Payload's flattened field config we walk. */
export interface FieldLike {
  name?: string;
  type: string;
  fields?: FieldLike[];
  flattenedFields?: FieldLike[];
  blocks?: {
    slug: string;
    fields?: FieldLike[];
    flattenedFields?: FieldLike[];
  }[];
}

/** Text-ish fields that never carry readable content. */
const SKIP_FIELD_NAMES = new Set([
  "slug",
  "url",
  "href",
  "path",
  "icon",
  "color",
  "filename",
  "mimeType",
  "embedUrl",
  "videoUrl",
  "audioUrl",
  "externalUrl",
  "supabaseUserId",
]);

interface LexicalNode {
  type?: string;
  text?: string;
  children?: LexicalNode[];
}

const BLOCK_NODE_TYPES = new Set([
  "paragraph",
  "heading",
  "quote",
  "listitem",
  "list",
  "code",
  "block",
  "upload",
  "horizontalrule",
  "tablerow",
]);

/** Plain text of a Lexical rich-text value (blocks become lines). */
export function lexicalToText(value: unknown): string {
  const root = (value as { root?: LexicalNode } | null)?.root;
  if (!root) return "";
  const out: string[] = [];
  const walk = (node: LexicalNode) => {
    if (typeof node.text === "string") out.push(node.text);
    if (node.type === "linebreak") out.push("\n");
    for (const child of node.children ?? []) walk(child);
    if (node.type && BLOCK_NODE_TYPES.has(node.type)) out.push("\n");
  };
  walk(root);
  return out
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * All readable text of a document, in field order: text, textarea and rich
 * text fields, including those inside groups, arrays, tabs and blocks.
 */
export function extractText(doc: unknown, fields: FieldLike[]): string {
  const parts: string[] = [];
  const visit = (value: unknown, fieldList: FieldLike[]) => {
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    for (const field of fieldList) {
      const sub = field.flattenedFields ?? field.fields;
      if (!field.name) {
        if (sub) visit(record, sub);
        continue;
      }
      if (SKIP_FIELD_NAMES.has(field.name)) continue;
      const v = record[field.name];
      if (v === null || v === undefined) continue;
      switch (field.type) {
        case "text":
        case "textarea":
          if (typeof v === "string" && v.trim()) parts.push(v.trim());
          else if (Array.isArray(v))
            parts.push(v.filter((x) => typeof x === "string").join(", "));
          break;
        case "richText": {
          const text = lexicalToText(v);
          if (text) parts.push(text);
          break;
        }
        case "group":
        case "tab":
          if (sub) visit(v, sub);
          break;
        case "array":
          if (Array.isArray(v) && sub) for (const row of v) visit(row, sub);
          break;
        case "blocks":
          if (Array.isArray(v)) {
            for (const row of v as { blockType?: string }[]) {
              const block = field.blocks?.find((b) => b.slug === row.blockType);
              const blockFields = block?.flattenedFields ?? block?.fields;
              if (blockFields) visit(row, blockFields);
            }
          }
          break;
        default:
          break;
      }
    }
  };
  visit(doc, fields);
  return parts.join("\n\n").trim();
}

/**
 * Split text into passages of about `size` characters on paragraph and
 * sentence boundaries, each starting with the tail of the previous one
 * (`overlap`) so an answer spanning a boundary is still found.
 */
export function chunkText(text: string, size = 1200, overlap = 150): string[] {
  const clean = text.replace(/\r/g, "").trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];
  const pieces = clean
    .split(/\n{2,}/)
    .flatMap((p) =>
      p.length <= size
        ? [p]
        : (p.match(/[^.!?]+[.!?]+["')\]]*\s*|.+$/g) ?? [p]),
    )
    .flatMap((p) => {
      // A single sentence longer than a passage: hard-split it.
      const out: string[] = [];
      for (let i = 0; i < p.length; i += size) out.push(p.slice(i, i + size));
      return out;
    });
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    const next = current ? `${current}\n\n${piece.trim()}` : piece.trim();
    if (next.length > size && current) {
      chunks.push(current.trim());
      const tail = current.slice(-overlap);
      current = `${tail.slice(tail.indexOf(" ") + 1)}\n\n${piece.trim()}`;
    } else {
      current = next;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export function normalizeAccessLevel(value: unknown): AccessLevel {
  return value === "members" || value === "premium" ? value : "public";
}

export function canAccess(level: AccessLevel, viewer: Viewer): boolean {
  if (level === "premium") return viewer.isPremium;
  if (level === "members") return viewer.isLoggedIn || viewer.isPremium;
  return true;
}

/** `/posts/{slug}` → `/posts/my-post`; null when there's no pattern. */
export function contentUrl(
  pattern: string | null | undefined,
  doc: { id: string | number; slug?: unknown },
): string | null {
  if (!pattern) return null;
  const slug =
    typeof doc.slug === "string" && doc.slug ? doc.slug : String(doc.id);
  return pattern
    .replaceAll("{slug}", encodeURIComponent(slug))
    .replaceAll("{id}", encodeURIComponent(String(doc.id)));
}

/**
 * A link that scrolls to and highlights the passage in the browser (a URL
 * text fragment, `#:~:text=`), using its first few words.
 */
export function highlightUrl(url: string, passage: string): string {
  if (url.includes("#")) return url;
  const words = passage
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => /\w/.test(w))
    .slice(0, 8)
    .join(" ");
  if (!words) return url;
  // Encode the characters text fragments reserve (-, &, ,) as well.
  const encoded = encodeURIComponent(words).replace(
    /[-&,]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${url}#:~:text=${encoded}`;
}

/** Split matches into what the viewer may read and what's locked for them. */
export function splitByAccess(
  matches: Passage[],
  viewer: Viewer,
  maxAllowed: number,
  maxGated = 3,
): { allowed: Passage[]; gated: Passage[] } {
  const allowed: Passage[] = [];
  const gated: Passage[] = [];
  const gatedDocs = new Set<string>();
  for (const m of matches) {
    if (canAccess(m.accessLevel, viewer)) {
      if (allowed.length < maxAllowed) allowed.push(m);
    } else {
      const key = `${m.collection}:${m.docId}`;
      // One passage per locked item is enough to describe it.
      if (!gatedDocs.has(key) && gated.length < maxGated) {
        gatedDocs.add(key);
        gated.push(m);
      }
    }
  }
  return { allowed, gated };
}

const LEVEL_LABEL: Record<AccessLevel, string> = {
  public: "free",
  members: "members-only",
  premium: "Premium",
};

/** Trim a passage for the locked-content summary (never the whole text). */
function teaser(text: string, max = 600): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max)}…`;
}

/**
 * The prompt block for the matched content. Allowed passages are given in
 * full, with highlight links. Locked ones follow the paywall: with the soft
 * paywall off they're left out entirely; with it on the model gets either a
 * bounded excerpt to summarize ("summary") or only the title ("title"), plus
 * the link where the member can unlock it.
 */
export function buildKnowledgeBlock(params: {
  allowed: Passage[];
  gated: Passage[];
  softPaywall: boolean;
  gatedAnswer: "summary" | "title";
  ctaUrl: string;
  origin?: string;
}): string {
  const { allowed, softPaywall, gatedAnswer, ctaUrl, origin = "" } = params;
  const gated = softPaywall ? params.gated : [];
  if (allowed.length === 0 && gated.length === 0) return "";
  const abs = (url: string) => (url.startsWith("/") ? `${origin}${url}` : url);

  const lines: string[] = [
    "## Site content",
    "Answer from the passages below when they're relevant, and cite each source you use as a markdown link with its title, e.g. [Title](url). If they don't cover the question, say so before answering from general knowledge.",
  ];
  allowed.forEach((p, i) => {
    // Highlight the passage, not the page title it usually starts with.
    const body = p.content.startsWith(p.title)
      ? p.content.slice(p.title.length)
      : p.content;
    const link = p.url ? abs(highlightUrl(p.url, body)) : null;
    lines.push(
      "",
      `[${i + 1}] ${p.title}${link ? ` — ${link}` : ""}`,
      p.content,
    );
  });

  if (gated.length > 0) {
    lines.push(
      "",
      "## Locked content",
      "These items also match, but the member hasn't unlocked them. Never quote them, list their steps or give details that would replace reading them.",
      gatedAnswer === "summary"
        ? "You may say what each one covers in at most two sentences, then tell the member which kind of content it is and give its unlock link."
        : "Only name the item and say it covers the question, then tell the member which kind of content it is and give its unlock link.",
    );
    for (const p of gated) {
      const unlock = abs(p.url ?? ctaUrl);
      lines.push(
        "",
        `- “${p.title}” (${LEVEL_LABEL[p.accessLevel]}) — unlock link: [Unlock “${p.title}”](${unlock})`,
      );
      if (gatedAnswer === "summary")
        lines.push(`  Excerpt: ${teaser(p.content)}`);
    }
  }
  return lines.join("\n");
}
