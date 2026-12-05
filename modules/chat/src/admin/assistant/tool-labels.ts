/**
 * Plain-language labels for the kit's MCP tools in the assistant panel.
 * Pure, so it unit-tests.
 */

export type ToolInput = Record<string, unknown> | undefined;

const str = (v: unknown): string | undefined =>
  typeof v === "string" || typeof v === "number" ? String(v) : undefined;

/** "posts" → "Posts", "community-posts" → "Community Posts". */
export function collectionLabel(slug: string | undefined): string {
  if (!slug) return "content";
  return slug
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** The record's title in a tool's input, if it names one. */
export function titleOf(input: ToolInput): string | undefined {
  const data = input?.data as Record<string, unknown> | undefined;
  return (
    str(data?.title) ??
    str(data?.name) ??
    str(input?.title) ??
    str(input?.name) ??
    undefined
  );
}

/** What a tool is doing / did, e.g. "Search Posts", "Create a draft in Posts". */
export function toolLabel(name: string, input: ToolInput): string {
  const col = collectionLabel(str(input?.collection));
  const title = titleOf(input);
  const named = title ? `: ${title}` : "";
  switch (name) {
    case "list_collections":
      return "Look at the collections";
    case "search_content":
      return `Search ${col}${str(input?.query) ? ` for "${str(input?.query)}"` : ""}`;
    case "read_content":
      return `Read from ${col}`;
    case "search":
      return `Search the site for "${str(input?.query) ?? ""}"`;
    case "fetch":
      return "Open a search result";
    case "create_content":
      return `Create in ${col}${named}`;
    case "update_content":
      return `Update in ${col}${named}`;
    case "delete_content":
      return `Delete from ${col}`;
    case "notify_create":
      return `Send a push notification${named}`;
    case "notify_schedule":
      return `Schedule a push notification${named}`;
    case "notify_list":
      return "List push notifications";
    case "notify_cancel":
      return "Cancel a push notification";
    case "generate_media":
      return "Generate an image";
    case "kit_updates": {
      const query = str(input?.query);
      if (query) return `Search Dream updates for "${query}"`;
      const since = str(input?.since);
      if (!since) return "Check Dream updates";
      return since.toLowerCase() === "installed"
        ? "Check Dream updates since your version"
        : `Check Dream updates since ${since}`;
    }
    default:
      return name
        .split("_")
        .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
        .join(" ");
  }
}

/**
 * Changes that can't be undone or reach people, so Confirm asks again
 * (decision Q17): deletes and push notifications.
 */
export function isHighRisk(name: string): boolean {
  return (
    /(^|_)delete(_|$)/.test(name) ||
    name === "notify_create" ||
    name === "notify_schedule"
  );
}

/** Where to see what a write touched: the record in /admin. */
export function recordHref(
  name: string,
  input: ToolInput,
  output: unknown,
): string | null {
  if (name.startsWith("delete") || name.includes("_delete")) return null;
  let collection = str(input?.collection);
  if (name.startsWith("notify_")) collection = "notifications";
  if (!collection) return null;
  let id = str(input?.id);
  if (!id && output && typeof output === "object" && "result" in output) {
    const text = String(output.result);
    id = /"id"\s*:\s*"?([\w-]+)"?/.exec(text)?.[1];
  }
  return id
    ? `/admin/collections/${collection}/${encodeURIComponent(id)}`
    : null;
}
