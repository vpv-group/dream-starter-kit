"use client";

import { BellIcon, ListFilterIcon, XIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@acme/ui/tabs";

import type { Comment, Discussion } from "../validators/comment";
import type { ProfileLite } from "./discussion-board";
import { DiscussionBoard } from "./discussion-board";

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
  onAddComment?: (body: string) => Promise<void> | void;
  onReply?: (parentId: string, body: string) => Promise<void> | void;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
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
  onAddComment,
  onReply,
  onReact,
  onResolve,
  onOpenThread,
  className,
}: NoteCommentsPanelProps) {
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
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Filter discussions"
            disabled
          >
            <ListFilterIcon className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Discussion notifications"
            disabled
          >
            <BellIcon className="size-4" />
          </Button>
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
              onAddComment={onAddComment}
              onReply={onReply}
              onReact={onReact}
              onResolve={onResolve}
              onOpen={(commentId) => {
                const c = comments.find((row) => row.id === commentId);
                if (c) onOpenThread?.(c.discussion_id, c.id);
              }}
            />
          </div>
        </TabsContent>
        <TabsContent value="analytics" className="mt-0 px-4 py-8">
          <p className="text-muted-foreground text-center text-sm">
            Analytics for this page will appear here.
          </p>
        </TabsContent>
      </Tabs>
    </aside>
  );
}
