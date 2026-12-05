import type { Note, NotePriority, NoteStatus } from "../../validators/note";

export const STATUS_OPTIONS: {
  value: NoteStatus;
  label: string;
  badgeClass: string;
}[] = [
  { value: "no_status", label: "No status", badgeClass: "bg-muted text-muted-foreground" },
  {
    value: "not_started",
    label: "Not started",
    badgeClass: "bg-secondary text-secondary-foreground",
  },
  {
    value: "in_progress",
    label: "In progress",
    badgeClass: "bg-primary/15 text-primary",
  },
  { value: "done", label: "Done", badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  {
    value: "canceled",
    label: "Canceled",
    badgeClass: "bg-destructive/15 text-destructive",
  },
];

export const BOARD_STATUS_ORDER: NoteStatus[] = [
  "no_status",
  "not_started",
  "in_progress",
  "done",
  "canceled",
];

export const PRIORITY_OPTIONS: {
  value: NotePriority;
  label: string;
  badgeClass: string;
}[] = [
  { value: "none", label: "None", badgeClass: "bg-muted text-muted-foreground" },
  { value: "low", label: "Low", badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-400" },
  {
    value: "medium",
    label: "Medium",
    badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-400",
  },
  {
    value: "high",
    label: "High",
    badgeClass: "bg-orange-500/15 text-orange-800 dark:text-orange-400",
  },
  {
    value: "urgent",
    label: "Urgent",
    badgeClass: "bg-destructive/15 text-destructive",
  },
];

export function statusLabel(status: NoteStatus | undefined): string {
  return (
    STATUS_OPTIONS.find((s) => s.value === (status ?? "no_status"))?.label ??
    "No status"
  );
}

export function priorityLabel(priority: NotePriority | undefined): string {
  return (
    PRIORITY_OPTIONS.find((p) => p.value === (priority ?? "none"))?.label ??
    "None"
  );
}

export function statusBadgeClass(status: NoteStatus | undefined): string {
  const fallback = STATUS_OPTIONS[0]?.badgeClass ?? "bg-muted text-muted-foreground";
  return (
    STATUS_OPTIONS.find((s) => s.value === (status ?? "no_status"))
      ?.badgeClass ?? fallback
  );
}

export function priorityBadgeClass(priority: NotePriority | undefined): string {
  const fallback = PRIORITY_OPTIONS[0]?.badgeClass ?? "bg-muted text-muted-foreground";
  return (
    PRIORITY_OPTIONS.find((p) => p.value === (priority ?? "none"))
      ?.badgeClass ?? fallback
  );
}

export function formatNoteDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function formatNoteDay(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

/** Feed view date — Notion-style MM/DD/YYYY. */
export function formatFeedDate(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${mm}/${dd}/${yyyy}`;
  } catch {
    return iso;
  }
}

export function noteWasEdited(note: {
  created_at: string;
  updated_at: string;
}): boolean {
  try {
    return (
      Math.abs(
        new Date(note.updated_at).getTime() -
          new Date(note.created_at).getTime(),
      ) > 60_000
    );
  } catch {
    return false;
  }
}

type PlateNode = Record<string, unknown>;

function nodeText(node: PlateNode): string {
  const children = node.children;
  if (!Array.isArray(children)) {
    const t = node.text;
    return typeof t === "string" ? t : "";
  }
  return children
    .map((c) => (typeof c === "object" && c !== null ? nodeText(c as PlateNode) : ""))
    .join("");
}

/** Plain-text preview from a Plate document. */
export function platePreview(
  content: Note["content"] | undefined,
  maxLen = 160,
): string {
  if (!content?.length) return "";
  const full = content.map((n) => nodeText(n as PlateNode)).join(" ").trim();
  const collapsed = full.replace(/\s+/g, " ");
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, maxLen - 1)}…`;
}

/**
 * Multi-line preview for Feed cards (preserves paragraph breaks like Notion).
 * Returns up to `maxLines` non-empty lines, joined with newlines.
 */
export function platePreviewLines(
  content: Note["content"] | undefined,
  maxLines = 12,
  maxChars = 900,
): string {
  if (!content?.length) return "";
  const lines = content
    .map((n) => nodeText(n as PlateNode).trim())
    .filter(Boolean);
  const clipped = lines.slice(0, maxLines);
  let out = clipped.join("\n");
  if (out.length > maxChars) out = `${out.slice(0, maxChars - 1)}…`;
  else if (lines.length > maxLines) out = `${out}\n…`;
  return out;
}

export function noteEffectiveStatus(note: Note): NoteStatus {
  return note.status ?? "no_status";
}

export function noteEffectivePriority(note: Note): NotePriority {
  return note.priority ?? "none";
}

export function initialsFromUserId(userId: string, currentUserId?: string): string {
  if (currentUserId && userId === currentUserId) return "You";
  return userId.slice(0, 2).toUpperCase();
}