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
  onAddComment?: (
    draft: import("./discussion-board").DiscussionCommentDraft,
  ) => Promise<void> | void;
  onReply?: (
    parentId: string,
    draft: import("./discussion-board").DiscussionCommentDraft,
  ) => Promise<void> | void;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
  onEdit?: (commentId: string, body: string) => Promise<void> | void;
  onDelete?: (commentId: string) => Promise<void> | void;
  onCopyLink?: (commentId: string) => void;
  onMarkUnread?: (commentId: string) => void;
  onOpenThread?: (discussionId: string, commentId: string) => void;
  onAcceptSuggestion?: (discussionId: string, suggestionId: string) => void;
  onDeclineSuggestion?: (discussionId: string, suggestionId: string) => void;
  className?: string;
}

/**
 * Docked right discussions & analytics panel. Discussions share
 * DiscussionBoard with the in-page section (same styles + thread rail).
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
  onAcceptSuggestion,
  onDeclineSuggestion,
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
      aria-label="Discussions"
    >
      <div className="border-border flex h-12 max-h-12 min-h-12 shrink-0 items-center gap-1 overflow-hidden border-b px-3">
        <h2 className="truncate text-sm font-semibold tracking-tight">
          Discussions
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

      <Tabs
        defaultValue="discussions"
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <div className="border-border border-b px-2">
          <TabsList
            variant="line"
            className="h-10 w-full justify-start gap-1 rounded-none bg-transparent p-0"
          >
            <TabsTrigger
              value="discussions"
              className={cn(
                "text-muted-foreground h-8 flex-none rounded-md border-0 px-2.5 text-sm font-medium shadow-none",
                "hover:text-foreground hover:bg-black/[0.06] dark:hover:bg-white/10",
                "data-[state=active]:text-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none",
              )}
            >
              Updates
            </TabsTrigger>
            <TabsTrigger
              value="analytics"
              className={cn(
                "text-muted-foreground h-8 flex-none rounded-md border-0 px-2.5 text-sm font-medium shadow-none",
                "hover:text-foreground hover:bg-black/[0.06] dark:hover:bg-white/10",
                "data-[state=active]:text-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none",
              )}
            >
              Analytics
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent
          value="discussions"
          className="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
        >
          <div className="px-3 py-3">
            <DiscussionBoard
              comments={comments}
              discussions={discussions}
              currentUserId={currentUserId ?? undefined}
              currentUser={currentUser}
              profiles={profiles}
              commentsSeenAt={commentsSeenAt}
              showTitle={false}
              sectionId={null}
              filter={filter}
              onAddComment={onAddComment}
              onReply={onReply}
              onReact={onReact}
              onResolve={onResolve}
              onEdit={onEdit}
              onDelete={onDelete}
              onCopyLink={onCopyLink}
              onMarkUnread={onMarkUnread}
              onAcceptSuggestion={onAcceptSuggestion}
              onDeclineSuggestion={onDeclineSuggestion}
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
              currentUserId={currentUserId}
            />
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  );
}
