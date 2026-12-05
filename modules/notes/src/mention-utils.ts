/**
 * Pure helpers for Plate mention nodes in note content / comments.
 */

export interface PlateMentionWalkNode {
  type?: string;
  key?: string;
  value?: string;
  text?: string;
  children?: PlateMentionWalkNode[];
}

/** Collect unique user ids from `mention` nodes (`key` = profile id). */
export function extractMentionUserIds(nodes: unknown): string[] {
  const ids = new Set<string>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as PlateMentionWalkNode;
    if (n.type === "mention" && typeof n.key === "string" && n.key.length > 0) {
      ids.add(n.key);
    }
    if (Array.isArray(n.children)) {
      for (const child of n.children) walk(child);
    }
  };
  if (Array.isArray(nodes)) {
    for (const node of nodes) walk(node);
  }
  return [...ids];
}

/** Plain text for notifications / body column; mentions become `@Name`. */
export function plateValueToPlainText(nodes: unknown): string {
  const parts: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as PlateMentionWalkNode;
    if (typeof n.text === "string") {
      parts.push(n.text);
      return;
    }
    if (n.type === "mention" && typeof n.value === "string") {
      parts.push(`@${n.value}`);
      return;
    }
    if (Array.isArray(n.children)) {
      for (const child of n.children) walk(child);
    }
    if (n.type === "p" || n.type === "paragraph") {
      parts.push("\n");
    }
  };
  if (Array.isArray(nodes)) {
    for (const node of nodes) walk(node);
  }
  // Trim trailing newlines without a quantified regex (CodeQL).
  let joined = parts.join("");
  let end = joined.length;
  while (end > 0 && joined.charCodeAt(end - 1) === 10) end -= 1;
  joined = joined.slice(0, end);
  return joined.trim();
}

/** Merge base recipients with @mentioned users (never the actor). */
export function mergeMentionRecipients(
  baseRecipientIds: readonly string[],
  mentionedUserIds: readonly string[],
  actorId: string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of [...baseRecipientIds, ...mentionedUserIds]) {
    if (!id || id === actorId || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
