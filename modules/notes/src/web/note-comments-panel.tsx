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
  DiscussionBoard,
  DiscussionFilterMenu,
  PageNotificationSettingsMenu,
} from "./discussion-board";
import { NoteAnalytics } from "./note-analytics";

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
 * Docked right discussions panel (not an overlay Sheet). Pushes the note so
 * the page stays fully visible. Updates tab reuses DiscussionBoard.
 */
export function NoteCommentsPanel({
  open,
  onOpenChange,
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
  onAddComment,
  onReply,
  onReact,
  onResolve,
  onEdit,
  onDelete,
  onCopyLink,
  onMarkUnread,
  onOpenThread,
  className,
}: NoteCommentsPanelProps) {
  const [filter, setFilter] = useState<DiscussionFilterState>(
    DEFAULT_DISCUSSION_FILTER,
  );
  const [mutedIds, setMutedIds] = useState<Set<string>>(() => new Set());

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
        "bg-muted/40 sticky top-0 flex h-[100dvh] w-full max-w-full shrink-0 flex-col border-l md:w-[22rem] lg:w-96",
        className,
      )}
      aria-label="Discussions"
    >
      <div className="flex items-center gap-1 border-b px-3 py-2.5">
        <h2 className="text-sm font-semibold tracking-tight">Discussions</h2>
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
                aria-label="Filter discussions"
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
            aria-label="Close discussions"
            onClick={() => onOpenChange(false)}
          >
            <XIcon className="size-4" />
          </Button>
        </div>
      </div>

      <Tabs defaultValue="updates" className="flex min-h-0 flex-1 flex-col">
        <div className="px-3 pt-3">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="updates">Updates</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent
          value="updates"
          className="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
        >
          <div className="px-3 py-4">
            <DiscussionBoard
              comments={comments}
              discussions={discussions}
              currentUserId={currentUserId ?? undefined}
              currentUser={currentUser}
              profiles={profiles}
              commentsSeenAt={commentsSeenAt}
              showTitle={false}
              filter={filter}
              mutedDiscussionIds={mutedIds}
              onAddComment={onAddComment}
              onReply={onReply}
              onReact={onReact}
              onResolve={onResolve}
              onEdit={onEdit}
              onDelete={onDelete}
              onCopyLink={onCopyLink}
              onMarkUnread={onMarkUnread}
              onMuteReplies={(discussionId) => {
                setMutedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(discussionId)) next.delete(discussionId);
                  else next.add(discussionId);
                  return next;
                });
              }}
              onOpen={(commentId) => {
                const c = comments.find((row) => row.id === commentId);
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
            />
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  );
}
