"use client";

import { useMemo, useState } from "react";
import { BellIcon, ListFilterIcon, XIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@acme/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@acme/ui/tabs";

import type { NoteActivityRow, NoteReadRow } from "../hooks/use-note-analytics";
import type { Comment, Discussion } from "../validators/comment";
import type { NoteNotifyLevel } from "../validators/note";
import type { DiscussionFilterState, ProfileLite } from "./discussion-board";
import {
  DEFAULT_DISCUSSION_FILTER,
  DiscussionFilterMenu,
  PageNotificationSettingsMenu,
} from "./discussion-board";
import { NoteAnalytics } from "./note-analytics";
import { NoteUpdates } from "./note-updates";

export interface NoteCommentsPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Display name reserved for analytics/activity copy. */
  noteTitle?: string;
  comments: Comment[];
  discussions?: Discussion[];
  currentUserId?: string | null;
  currentUser?: ProfileLite | null;
  profiles?: Record<string, ProfileLite>;
  commentsSeenAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  activity?: NoteActivityRow[];
  reads?: NoteReadRow[];
  notifyLevel?: NoteNotifyLevel;
  onNotifyLevel?: (level: NoteNotifyLevel) => void;
  onAddComment?: (body: string) => Promise<void> | void;
  onReply?: (parentId: string, body: string) => Promise<void> | void;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
  onEdit?: (commentId: string, body: string) => Promise<void> | void;
  onDelete?: (commentId: string) => Promise<void> | void;
  onCopyLink?: (commentId: string) => void;
  onMarkUnread?: (commentId: string) => void;
  onOpenThread?: (discussionId: string, commentId: string) => void;
  className?: string;
}

/**
 * Docked right updates & analytics panel. Pushes the note so the page stays
 * fully visible.
 */
export function NoteCommentsPanel({
  open,
  onOpenChange,
  noteTitle = "Untitled",
  comments,
  discussions = [],
  currentUserId,
  currentUser,
  profiles = {},
  commentsSeenAt,
  createdAt,
  updatedAt,
  createdBy,
  updatedBy,
  activity = [],
  reads = [],
  notifyLevel = "mentions",
  onNotifyLevel,
  onOpenThread,
  className,
}: NoteCommentsPanelProps) {
  const [filter, setFilter] = useState<DiscussionFilterState>(
    DEFAULT_DISCUSSION_FILTER,
  );

  const people = useMemo(() => {
    const ids = new Set<string>();
    for (const c of comments) ids.add(c.created_by);
    const rows: ProfileLite[] = [];
    for (const id of ids) {
      const p = profiles[id];
      rows.push(p ?? { id, display_name: "Member" });
    }
    rows.sort((a, b) =>
      (a.display_name ?? "").localeCompare(b.display_name ?? ""),
    );
    return rows;
  }, [comments, profiles]);

  const filteredComments = useMemo(() => {
    if (!filter.types.comments) return [];
    const discussionById = new Map(discussions.map((d) => [d.id, d]));
    const roots = comments.filter((c) => !c.parent_id);
    const visibleRootIds = new Set(
      roots
        .filter((c) => {
          const discussion = discussionById.get(c.discussion_id);
          const resolved = !!discussion?.is_resolved;
          if (resolved) return filter.status.resolved;
          if (!filter.status.open) return false;
          const seenMs = commentsSeenAt
            ? new Date(commentsSeenAt).getTime()
            : 0;
          const unread =
            !!currentUserId &&
            c.created_by !== currentUserId &&
            new Date(c.created_at).getTime() > seenMs;
          if (unread && !filter.status.unread) return false;
          if (!unread && !filter.status.read) return false;
          if (
            filter.personIds !== null &&
            !filter.personIds.has(c.created_by)
          ) {
            return false;
          }
          return true;
        })
        .map((c) => c.id),
    );
    return comments.filter(
      (c) =>
        visibleRootIds.has(c.id) ||
        (c.parent_id != null && visibleRootIds.has(c.parent_id)),
    );
  }, [comments, discussions, filter, commentsSeenAt, currentUserId]);

  const pageNotify =
    notifyLevel === "all" || notifyLevel === "important"
      ? notifyLevel
      : "mentions";

  const filterActive =
    !filter.types.comments ||
    !filter.types.suggestions ||
    !filter.status.open ||
    !filter.status.unread ||
    !filter.status.read ||
    filter.status.resolved ||
    filter.personIds !== null;

  if (!open) return null;

  return (
    <aside
      className={cn(
        "bg-background flex h-full min-h-full w-full max-w-full shrink-0 flex-col self-stretch border-l md:w-[22rem] lg:w-96",
        className,
      )}
      aria-label="Updates"
    >
      <div className="border-border flex h-12 max-h-12 min-h-12 shrink-0 items-center gap-1 overflow-hidden border-b px-3">
        <h2 className="truncate text-sm font-semibold tracking-tight">
          Updates
        </h2>
        <div className="ms-auto flex items-center gap-0.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={cn(
                  "size-8",
                  filterActive && "bg-sky-50 text-sky-600 hover:bg-sky-100",
                )}
                aria-label="Filter updates"
              >
                <ListFilterIcon className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DiscussionFilterMenu
              filter={filter}
              onChange={setFilter}
              people={people}
              currentUserId={currentUserId ?? undefined}
            />
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label="Page notification settings"
              >
                <BellIcon className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <PageNotificationSettingsMenu
              value={pageNotify}
              onChange={(next) => onNotifyLevel?.(next)}
            />
          </DropdownMenu>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Close updates"
            onClick={() => onOpenChange(false)}
          >
            <XIcon className="size-4" />
          </Button>
        </div>
      </div>

      <Tabs
        defaultValue="updates"
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <div className="border-b px-3">
          <TabsList
            variant="line"
            className="h-10 w-full justify-start gap-4 rounded-none bg-transparent p-0"
          >
            <TabsTrigger
              value="updates"
              className="data-[state=active]:border-foreground h-10 flex-none rounded-none border-0 border-b-2 border-transparent px-0 pb-0 shadow-none data-[state=active]:shadow-none"
            >
              Updates
            </TabsTrigger>
            <TabsTrigger
              value="analytics"
              className="data-[state=active]:border-foreground h-10 flex-none rounded-none border-0 border-b-2 border-transparent px-0 pb-0 shadow-none data-[state=active]:shadow-none"
            >
              Analytics
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent
          value="updates"
          className="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
        >
          <div className="px-3">
            <NoteUpdates
              noteTitle={noteTitle}
              currentUserId={currentUserId}
              currentUser={currentUser}
              profiles={profiles}
              comments={filteredComments}
              activity={activity}
              createdAt={createdAt}
              createdBy={createdBy}
              onReply={(parentId) => {
                const c = comments.find((row) => row.id === parentId);
                if (c) onOpenThread?.(c.discussion_id, c.id);
              }}
            />
          </div>
        </TabsContent>
        <TabsContent
          value="analytics"
          className="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
        >
          <div className="px-3 py-4">
            <NoteAnalytics
              createdAt={createdAt}
              updatedAt={updatedAt}
              createdBy={createdBy}
              updatedBy={updatedBy}
              activity={activity}
              reads={reads}
              profiles={profiles}
              currentUserId={currentUserId}
            />
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  );
}
