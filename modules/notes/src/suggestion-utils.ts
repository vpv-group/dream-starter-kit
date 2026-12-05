/**
 * Extract Plate suggestion marks from note content for discussion sync.
 */

export interface ExtractedSuggestion {
  suggestionId: string;
  type: "insert" | "remove" | "update" | "replace";
  text: string;
  newText: string;
  userId?: string;
}

interface WalkNode {
  text?: string;
  children?: WalkNode[];
  suggestion?: boolean;
  [key: string]: unknown;
}

function suggestionEntries(node: WalkNode): {
  id: string;
  type?: string;
  userId?: string;
}[] {
  const out: {
    id: string;
    type?: string;
    userId?: string;
  }[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (!key.startsWith("suggestion_") || key === "suggestion_history") {
      continue;
    }
    const id = key.slice("suggestion_".length);
    if (!id) continue;
    if (value && typeof value === "object") {
      const v = value as { id?: string; type?: string; userId?: string };
      out.push({
        id: typeof v.id === "string" ? v.id : id,
        type: typeof v.type === "string" ? v.type : undefined,
        userId: typeof v.userId === "string" ? v.userId : undefined,
      });
    } else {
      out.push({ id });
    }
  }
  return out;
}

/** Collect unique suggestions with aggregated text from Plate value. */
export function extractSuggestionsFromContent(
  nodes: unknown,
): ExtractedSuggestion[] {
  const byId = new Map<
    string,
    {
      type: ExtractedSuggestion["type"];
      text: string;
      newText: string;
      userId?: string;
    }
  >();

  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as WalkNode;
    if (typeof n.text === "string" && n.suggestion) {
      for (const entry of suggestionEntries(n)) {
        const type =
          (entry.type as ExtractedSuggestion["type"] | undefined) ?? "insert";
        const cur = byId.get(entry.id) ?? {
          type,
          text: "",
          newText: "",
          userId: entry.userId,
        };
        if (type === "remove") {
          cur.text += n.text;
        } else if (type === "insert") {
          cur.newText += n.text;
        } else {
          cur.newText += n.text;
        }
        if (entry.userId) cur.userId = entry.userId;
        cur.type = type;
        byId.set(entry.id, cur);
      }
    }
    if (Array.isArray(n.children)) {
      for (const child of n.children) walk(child);
    }
  };

  if (Array.isArray(nodes)) {
    for (const node of nodes) walk(node);
  }

  return [...byId.entries()].map(([suggestionId, v]) => ({
    suggestionId,
    type: v.type,
    text: v.text,
    newText: v.newText,
    userId: v.userId,
  }));
}

/** Plain body for a suggestion discussion comment. */
export function suggestionCommentBody(s: ExtractedSuggestion): string {
  if (s.type === "remove") {
    return `Delete: "${s.text}"`;
  }
  if (s.type === "insert") {
    return `Add: "${s.newText || "line breaks"}"`;
  }
  if (s.type === "replace") {
    return `Replace: "${s.text}" → "${s.newText}"`;
  }
  return `Update: "${s.newText || s.text}"`;
}

export function suggestionDocumentContent(suggestionId: string): string {
  return `suggestion:${suggestionId}`;
}

export function parseSuggestionDocumentContent(
  documentContent: string | null | undefined,
): string | null {
  if (!documentContent?.startsWith("suggestion:")) return null;
  const id = documentContent.slice("suggestion:".length).trim();
  return id.length > 0 ? id : null;
}

/** Avoid ReDoS: trim trailing newlines without a quantified pattern. */
export function trimTrailingNewlines(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 10 /* \n */) end -= 1;
  return value.slice(0, end);
}
