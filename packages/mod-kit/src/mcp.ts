/**
 * Small helpers for module MCP tools (`server.mcp`), so every module pages,
 * resolves and reports errors the same way. Pure: safe in tests and in any
 * server code.
 */

/** Largest page a list tool should return. */
export const MCP_MAX_PAGE = 100;

/** Clamp a requested page size to 1…max (default 25). */
export function pageSize(
  limit: number | undefined,
  max = MCP_MAX_PAGE,
): number {
  if (!limit || !Number.isFinite(limit)) return Math.min(25, max);
  return Math.max(1, Math.min(Math.floor(limit), max));
}

/**
 * An opaque cursor: the sort values of the last row plus its id, so the next
 * page starts after it (keyset paging; stable while rows change). Tools pass
 * `next_cursor` back as `after`.
 */
export interface McpCursor {
  /** The last row's sort value(s), in sort order. */
  v: (string | number | boolean | null)[];
  /** The last row's id (the tie-breaker). */
  id: string;
}

export function encodeCursor(cursor: McpCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

/** Decode a cursor; throws a tool-friendly error when it's not one of ours. */
export function decodeCursor(after: string): McpCursor {
  try {
    const parsed = JSON.parse(
      Buffer.from(after, "base64url").toString("utf8"),
    ) as Partial<McpCursor>;
    if (Array.isArray(parsed.v) && typeof parsed.id === "string") {
      return { v: parsed.v, id: parsed.id };
    }
  } catch {
    // fall through
  }
  throw new McpToolError(
    "That `after` cursor isn't valid.",
    "Pass the `next_cursor` from the previous page unchanged, or leave `after` out to start again.",
  );
}

/**
 * A page of results in the shape every module tool returns: `items`, and
 * `next_cursor` when there may be more (null at the end).
 */
export function pageOf<T>(
  rows: T[],
  limit: number,
  cursorOf: (row: T) => McpCursor,
): { items: T[]; next_cursor: string | null } {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    next_cursor:
      rows.length > limit && last !== undefined
        ? encodeCursor(cursorOf(last))
        : null,
  };
}

/**
 * An error the model can act on: what went wrong, then what to do next. The
 * MCP server returns `message` as the tool's error text.
 */
export class McpToolError extends Error {
  readonly hint?: string;
  constructor(message: string, hint?: string) {
    super(hint ? `${message} ${hint}` : message);
    this.name = "McpToolError";
    this.hint = hint;
  }
}

/** Throw an McpToolError. */
export function toolError(message: string, hint?: string): never {
  throw new McpToolError(message, hint);
}

/**
 * Resolve something the model named by id, key or name against a list of
 * candidates: exact id/key first, then a case-insensitive name match. Errors
 * list the valid options (up to 20) so the model can retry.
 */
export function resolveRef<T>(
  ref: string,
  candidates: readonly T[],
  opts: {
    what: string;
    keys: (c: T) => (string | null | undefined)[];
    names: (c: T) => (string | null | undefined)[];
    label: (c: T) => string;
  },
): T {
  const want = ref.trim();
  const exact = candidates.filter((c) => opts.keys(c).includes(want));
  if (exact.length === 1 && exact[0] !== undefined) return exact[0];
  const lower = want.toLowerCase();
  const byName = candidates.filter((c) =>
    opts.names(c).some((n) => n?.toLowerCase() === lower),
  );
  if (byName.length === 1 && byName[0] !== undefined) return byName[0];
  const options = candidates.slice(0, 20).map(opts.label).join(", ");
  if (byName.length > 1) {
    return toolError(
      `More than one ${opts.what} is called "${want}".`,
      `Use the id instead. Options: ${options}.`,
    );
  }
  return toolError(
    `No ${opts.what} matches "${want}".`,
    candidates.length > 0
      ? `Options: ${options}${candidates.length > 20 ? ", …" : ""}.`
      : `There are no ${opts.what}s yet.`,
  );
}

/** Escape `%`, `_` and `\` for a Postgres LIKE/ILIKE pattern. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
