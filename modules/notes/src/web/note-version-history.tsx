"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  InfoIcon,
  LockIcon,
  PanelLeftIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
import { format } from "date-fns";

import { useSession, useSupabase } from "@acme/api";
import { cn } from "@acme/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@acme/ui/tooltip";
import { toast } from "@acme/ui/toast";

import type { Comment, Discussion } from "../validators/comment";
import type { Note } from "../validators/note";
import {
  formatVersionWhen,
  groupNoteVersions,
  useBookmarkNoteVersion,
  useNoteVersions,
  useRestoreNoteVersion,
  type VersionGroupBy,
  type VersionListEntry,
} from "../hooks/use-note-versions";
import { useNoteAuthors } from "../hooks/use-note-authors";
import { NotesEditor } from "./notes-editor";
import { DiscussionBoard, type ProfileLite } from "./discussion-board";

export interface NoteVersionHistoryProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  note: Note;
  /** Live title/content for "current version" + restore snapshot. */
  liveTitle: string;
  liveContent: Note["content"];
  liveIcon?: string | null;
  liveCoverUrl?: string | null;
  comments?: Comment[];
  discussions?: Discussion[];
  profiles?: Record<string, ProfileLite>;
  currentUserId?: string | null;
  onRestored?: (next: {
    title: string;
    content: Note["content"];
    icon: string | null;
    coverUrl: string | null;
  }) => void;
}

const GROUP_LABELS: Record<VersionGroupBy, string> = {
  "1m": "1 minute",
  "15m": "15 minutes",
  "1h": "1 hour",
  bookmarks: "Bookmarks",
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Full-screen Notion-style Version history: sidebar list + read-only preview
 * + Begin restore.
 */
export function NoteVersionHistory({
  open,
  onOpenChange,
  note,
  liveTitle,
  liveContent,
  liveIcon,
  liveCoverUrl,
  comments = [],
  discussions = [],
  profiles: profilesProp = {},
  currentUserId,
  onRestored,
}: NoteVersionHistoryProps) {
  const versionsQuery = useNoteVersions(open ? note.id : undefined);
  const bookmark = useBookmarkNoteVersion();
  const restore = useRestoreNoteVersion();
  const [groupBy, setGroupBy] = useState<VersionGroupBy>("1m");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailEntryId, setDetailEntryId] = useState<string | null>(null);

  const versions = versionsQuery.data ?? [];
  const entries = useMemo(
    () => groupNoteVersions(versions, groupBy),
    [versions, groupBy],
  );

  const authorIds = useMemo(() => {
    const ids = new Set<string>();
    for (const e of entries) for (const id of e.authorIds) ids.add(id);
    for (const v of versions) if (v.created_by) ids.add(v.created_by);
    return [...ids];
  }, [entries, versions]);
  const authors = useNoteAuthors(authorIds);
  const profiles = useMemo(() => {
    return { ...(authors.data ?? {}), ...profilesProp };
  }, [authors.data, profilesProp]);

  const seededCurrent = useRef(false);
  const supabase = useSupabase();
  const { user } = useSession();

  useEffect(() => {
    if (!open) {
      setSelectedId(null);
      setDetailEntryId(null);
      seededCurrent.current = false;
      return;
    }
    if (entries.length > 0 && !selectedId) {
      setSelectedId(entries[0]!.id);
    }
  }, [open, entries, selectedId]);

  // Ensure at least a "current" snapshot exists when opening history.
  useEffect(() => {
    if (!open || !user || !versionsQuery.isSuccess || seededCurrent.current) {
      return;
    }
    if (versions.length > 0) {
      seededCurrent.current = true;
      return;
    }
    seededCurrent.current = true;
    void supabase
      .from("mod_notes_versions")
      .insert({
        note_id: note.id,
        workspace_id: note.workspace_id,
        title: liveTitle || "Untitled",
        content: liveContent as never,
        icon: liveIcon ?? null,
        cover_url: liveCoverUrl ?? null,
        created_by: user.id,
      } as never)
      .then(() => versionsQuery.refetch());
  }, [
    open,
    user,
    versionsQuery.isSuccess,
    versions.length,
    supabase,
    note.id,
    note.workspace_id,
    liveTitle,
    liveContent,
    liveIcon,
    liveCoverUrl,
    versionsQuery,
  ]);

  const selected =
    entries.find((e) => e.id === selectedId) ?? entries[0] ?? null;
  const isCurrent =
    !!selected &&
    !!versions[0] &&
    selected.version.id === versions[0].id;
  const previewTitle = selected?.version.title ?? liveTitle;
  const previewContent = selected?.version.content ?? liveContent;
  const previewIcon = selected?.version.icon ?? liveIcon ?? null;

  const detailEntry =
    detailEntryId != null
      ? (entries.find((e) => e.id === detailEntryId) ?? null)
      : null;

  const activityRows = useMemo(() => {
    if (!detailEntry) return [];
    const start = new Date(detailEntry.createdAt).getTime() - 60_000;
    const end = new Date(detailEntry.createdAt).getTime() + 60_000;
    const rows: {
      id: string;
      actorId: string | null;
      label: string;
      at: string;
    }[] = [];
    for (const v of versions) {
      if (!detailEntry.versionIds.includes(v.id)) continue;
      rows.push({
        id: `edit-${v.id}`,
        actorId: v.created_by,
        label: "edited",
        at: v.created_at,
      });
    }
    for (const c of comments) {
      const t = new Date(c.created_at).getTime();
      if (t < start || t > end) continue;
      rows.push({
        id: `c-${c.id}`,
        actorId: c.created_by,
        label: c.parent_id ? "replied to a comment" : "commented",
        at: c.created_at,
      });
      const reactions = c.reactions ?? {};
      for (const [emoji, userIds] of Object.entries(reactions)) {
        for (const uid of userIds) {
          rows.push({
            id: `r-${c.id}-${uid}-${emoji}`,
            actorId: uid,
            label: "reacted",
            at: c.updated_at || c.created_at,
          });
        }
      }
    }
    rows.sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
    );
    return rows;
  }, [detailEntry, versions, comments]);

  if (!open) return null;

  const onBeginRestore = () => {
    if (!selected) return;
    void restore
      .mutateAsync({
        noteId: note.id,
        workspaceId: note.workspace_id,
        version: selected.version,
        current: {
          title: liveTitle,
          content: liveContent,
          icon: liveIcon,
          coverUrl: liveCoverUrl,
        },
      })
      .then(() => {
        onRestored?.({
          title: selected.version.title,
          content: selected.version.content,
          icon: selected.version.icon,
          coverUrl: selected.version.cover_url,
        });
        toast.success("Version restored");
        onOpenChange(false);
      })
      .catch(() => toast.error("Could not restore version"));
  };

  return (
    <div className="bg-background fixed inset-0 z-50 flex flex-col">
      <div className="flex min-h-0 flex-1">
        {sidebarOpen ? (
          <aside className="bg-muted/30 flex w-72 shrink-0 flex-col border-r md:w-80">
            {detailEntry ? (
              <VersionDetailSidebar
                entry={detailEntry}
                activity={activityRows}
                profiles={profiles}
                onBack={() => setDetailEntryId(null)}
              />
            ) : (
              <>
                <div className="flex items-start gap-2 border-b px-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground text-xs font-medium">
                      Version history
                    </p>
                    <p className="truncate text-sm font-semibold">
                      {liveIcon ? `${liveIcon} ` : null}
                      {liveTitle || "Untitled"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 shrink-0"
                    aria-label="Hide version list"
                    onClick={() => setSidebarOpen(false)}
                  >
                    <PanelLeftIcon className="size-4" />
                  </Button>
                </div>

                <div className="border-b px-3 py-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="h-7 gap-1 rounded-full px-2.5 text-xs"
                      >
                        Group by {groupBy === "bookmarks" ? "Bookmarks" : groupBy}
                        <ChevronDownIcon className="size-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-44">
                      <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
                        Group changes by
                      </DropdownMenuLabel>
                      {(
                        ["1m", "15m", "1h", "bookmarks"] as VersionGroupBy[]
                      ).map((g) => (
                        <DropdownMenuItem
                          key={g}
                          onSelect={() => setGroupBy(g)}
                        >
                          {GROUP_LABELS[g]}
                          {groupBy === g ? (
                            <span className="ms-auto text-xs">✓</span>
                          ) : null}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <ul className="min-h-0 flex-1 overflow-y-auto py-1">
                  {entries.length === 0 ? (
                    <li className="text-muted-foreground px-3 py-6 text-sm">
                      {groupBy === "bookmarks"
                        ? "No bookmarked versions yet."
                        : "No versions yet. Edits will appear here."}
                    </li>
                  ) : (
                    entries.map((entry) => (
                      <VersionListItem
                        key={entry.id}
                        entry={entry}
                        selected={selected?.id === entry.id}
                        profiles={profiles}
                        onSelect={() => setSelectedId(entry.id)}
                        onOpenDetail={() => {
                          setSelectedId(entry.id);
                          setDetailEntryId(entry.id);
                        }}
                        onToggleBookmark={() => {
                          void bookmark.mutateAsync({
                            versionId: entry.version.id,
                            noteId: note.id,
                            bookmarked: !entry.bookmarked,
                          });
                        }}
                      />
                    ))
                  )}
                </ul>
              </>
            )}
          </aside>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="border-border flex h-12 shrink-0 items-center gap-2 border-b px-4">
            {!sidebarOpen ? (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label="Show version list"
                onClick={() => setSidebarOpen(true)}
              >
                <PanelLeftIcon className="size-4" />
              </Button>
            ) : null}
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="truncate text-sm font-medium">
                {selected
                  ? formatVersionWhen(selected.createdAt)
                  : "Version history"}
              </span>
              {isCurrent ? (
                <Badge variant="secondary" className="rounded-full text-[10px]">
                  Current version
                </Badge>
              ) : null}
            </div>
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5"
              disabled={!selected || restore.isPending}
              onClick={onBeginRestore}
            >
              <RotateCcwIcon className="size-3.5" />
              Begin restore
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              aria-label="Close version history"
              onClick={() => onOpenChange(false)}
            >
              <XIcon className="size-4" />
            </Button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
              <div className="mb-6 flex items-start gap-3">
                {previewIcon ? (
                  <span className="text-4xl leading-none">{previewIcon}</span>
                ) : null}
                <h1 className="text-4xl font-semibold tracking-tight">
                  {previewTitle || "Untitled"}
                </h1>
              </div>

              {comments.length > 0 ? (
                <div className="mb-8">
                  <DiscussionBoard
                    comments={comments}
                    discussions={discussions}
                    profiles={profiles}
                    currentUserId={currentUserId ?? undefined}
                    showTitle
                    sectionId={null}
                    draftMode
                  />
                </div>
              ) : null}

              <NotesEditor
                value={previewContent}
                style="basic"
                readOnly
                hideToolbars
                hideFixedToolbar
                showAiSettings={false}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function VersionListItem({
  entry,
  selected,
  profiles,
  onSelect,
  onOpenDetail,
  onToggleBookmark,
}: {
  entry: VersionListEntry;
  selected: boolean;
  profiles: Record<string, ProfileLite>;
  onSelect: () => void;
  onOpenDetail: () => void;
  onToggleBookmark: () => void;
}) {
  const names = entry.authorIds.map(
    (id) => profiles[id]?.display_name?.trim() || "Someone",
  );

  return (
    <li>
      <div
        className={cn(
          "group mx-2 flex cursor-pointer items-start gap-1 rounded-lg px-2 py-2.5",
          selected && "bg-background shadow-sm",
          !selected && "hover:bg-muted/60",
        )}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        role="button"
        tabIndex={0}
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {formatVersionWhen(entry.createdAt)}
          </p>
          <p className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs">
            {names.length === 0 ? (
              <span>Unknown</span>
            ) : (
              names.map((n, i) => (
                <span key={`${entry.id}-${i}`} className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-sky-500" />
                  {n}
                </span>
              ))
            )}
          </p>
        </div>
        <div
          className={cn(
            "flex shrink-0 items-center gap-0.5 transition-opacity",
            selected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
          )}
        >
          {entry.locked ? (
            <LockIcon className="text-muted-foreground size-3.5" />
          ) : null}
          {!entry.locked && !selected ? (
            <InfoIcon className="text-muted-foreground size-3.5" />
          ) : null}
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7"
                  aria-label={
                    entry.bookmarked
                      ? "Remove bookmark"
                      : "Bookmark this version"
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleBookmark();
                  }}
                >
                  <BookmarkIcon
                    className={cn(
                      "size-3.5",
                      entry.bookmarked && "fill-foreground",
                    )}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {entry.bookmarked
                  ? "Remove bookmark"
                  : "Bookmark this version"}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            aria-label="Version details"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDetail();
            }}
          >
            <ChevronRightIcon className="size-3.5" />
          </Button>
        </div>
      </div>
    </li>
  );
}

function VersionDetailSidebar({
  entry,
  activity,
  profiles,
  onBack,
}: {
  entry: VersionListEntry;
  activity: {
    id: string;
    actorId: string | null;
    label: string;
    at: string;
  }[];
  profiles: Record<string, ProfileLite>;
  onBack: () => void;
}) {
  const names = entry.authorIds.map(
    (id) => profiles[id]?.display_name?.trim() || "Someone",
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b px-2 py-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 gap-1 px-2"
          onClick={onBack}
        >
          <ChevronLeftIcon className="size-4" />
          All versions
        </Button>
      </div>
      <div className="border-b px-3 py-3">
        <p className="text-sm font-semibold">
          {formatVersionWhen(entry.createdAt)}
        </p>
        <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-1.5 text-xs">
          {names.map((n, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-sky-500" />
              {n}
            </span>
          ))}
        </p>
      </div>
      <ul className="relative min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <div
          className="bg-border absolute start-[1.35rem] top-4 bottom-4 w-px"
          aria-hidden
        />
        {activity.length === 0 ? (
          <li className="text-muted-foreground ps-10 text-sm">
            No activity in this window.
          </li>
        ) : (
          activity.map((row) => {
            const p = row.actorId ? profiles[row.actorId] : null;
            const name = p?.display_name?.trim() || "Someone";
            return (
              <li key={row.id} className="relative mb-4 flex gap-2 ps-1">
                <Avatar className="bg-background relative z-[1] size-6 shrink-0 border">
                  {p?.avatar_url ? (
                    <AvatarImage src={p.avatar_url} alt="" />
                  ) : null}
                  <AvatarFallback className="text-[9px]">
                    {initials(name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 pt-0.5">
                  <p className="text-sm">
                    <span className="font-medium">{name}</span>{" "}
                    <span className="text-muted-foreground">{row.label}</span>
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {format(new Date(row.at), "h:mm:ss a")}
                  </p>
                </div>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
