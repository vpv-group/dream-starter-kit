import type { Note, NotePriority, NoteStatus } from "../../validators/note";

/** shadcn Badge tone variants (theme-aware light/dark). */
export type NotesBadgeTone =
  "neutral" | "secondary" | "info" | "success" | "warning" | "danger";

export const STATUS_OPTIONS: {
  value: NoteStatus;
  label: string;
  badge: NotesBadgeTone;
}[] = [
  { value: "no_status", label: "No status", badge: "neutral" },
  { value: "not_started", label: "Not started", badge: "secondary" },
  { value: "in_progress", label: "In progress", badge: "info" },
  { value: "done", label: "Done", badge: "success" },
  { value: "canceled", label: "Canceled", badge: "danger" },
];

export const PRIORITY_OPTIONS: {
  value: NotePriority;
  label: string;
  badge: NotesBadgeTone;
}[] = [
  { value: "none", label: "None", badge: "neutral" },
  { value: "low", label: "Low", badge: "info" },
  { value: "medium", label: "Medium", badge: "warning" },
  { value: "high", label: "High", badge: "warning" },
  { value: "urgent", label: "Urgent", badge: "danger" },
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

export function statusBadgeVariant(
  status: NoteStatus | undefined,
): NotesBadgeTone {
  return (
    STATUS_OPTIONS.find((s) => s.value === (status ?? "no_status"))?.badge ??
    "neutral"
  );
}

export function priorityBadgeVariant(
  priority: NotePriority | undefined,
): NotesBadgeTone {
  return (
    PRIORITY_OPTIONS.find((p) => p.value === (priority ?? "none"))?.badge ??
    "neutral"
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
    .map((c) =>
      typeof c === "object" && c !== null ? nodeText(c as PlateNode) : "",
    )
    .join("");
}

/** Plain-text preview from a Plate document. */
export function platePreview(
  content: Note["content"] | undefined,
  maxLen = 160,
): string {
  if (!content?.length) return "";
  const full = content
    .map((n) => nodeText(n as PlateNode))
    .join(" ")
    .trim();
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

export function initialsFromUserId(
  userId: string,
  currentUserId?: string,
): string {
  if (currentUserId && userId === currentUserId) return "You";
  return userId.slice(0, 2).toUpperCase();
}
