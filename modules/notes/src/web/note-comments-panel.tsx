"use client";

import { useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";

import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Button } from "@acme/ui/button";
import { Separator } from "@acme/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@acme/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@acme/ui/tabs";

import type { Comment } from "../validators/comment";
import type { ProfileLite } from "./note-discussions";

export interface NoteCommentsPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Display name for “commented in …” lines (fictional / live note title). */
  noteTitle?: string;
  comments: Comment[];
  currentUserId?: string | null;
  profiles?: Record<string, ProfileLite>;
  onReply?: (commentId: string, body?: string) => void | Promise<void>;
  onOpenThread?: (discussionId: string, commentId: string) => void;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Archive 9 right Sheet: Updates | Analytics. Controlled open.
 */
export function NoteCommentsPanel({
  open,
  onOpenChange,
  noteTitle = "this page",
  comments,
  currentUserId,
  profiles = {},
  onReply,
  onOpenThread,
}: NoteCommentsPanelProps) {
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [pending, setPending] = useState(false);

  const feed = useMemo(
    () =>
      [...comments].sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
    [comments],
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 sm:max-w-md"
        aria-label="Page updates and analytics"
      >
        <SheetHeader className="border-b px-4 py-3">
          <SheetTitle className="text-base">Comments</SheetTitle>
          <SheetDescription className="sr-only">
            Page updates and analytics
          </SheetDescription>
        </SheetHeader>
        <Tabs defaultValue="updates" className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-4 mt-3 grid w-auto grid-cols-2">
            <TabsTrigger value="updates">Updates</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>
          <TabsContent
            value="updates"
            className="mt-0 flex-1 space-y-4 overflow-y-auto px-4 py-4"
          >
            {feed.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No comments on this page yet.
              </p>
            ) : (
              feed.map((c) => {
                const author = profiles[c.created_by];
                const isYou = currentUserId && c.created_by === currentUserId;
                const name = isYou
                  ? "You"
                  : (author?.display_name?.trim() ?? "Member");
                return (
                  <div key={c.id} className="space-y-2">
                    <button
                      type="button"
                      className="hover:bg-muted/40 flex w-full items-start gap-2 rounded-md p-1 text-left"
                      onClick={() => onOpenThread?.(c.discussion_id, c.id)}
                    >
                      <Avatar className="size-7">
                        {author?.avatar_url ? (
                          <AvatarImage src={author.avatar_url} alt="" />
                        ) : null}
                        <AvatarFallback className="text-xs">
                          {initials(name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">
                          <span className="font-medium">{name}</span>
                          {" commented in "}
                          <span className="font-medium">{noteTitle}</span>
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {formatDistanceToNow(new Date(c.created_at), {
                            addSuffix: true,
                          })}
                        </p>
                        <p className="mt-2 text-sm whitespace-pre-wrap">
                          {c.body?.trim() ?? "Comment"}
                        </p>
                      </div>
                    </button>
                    {onReply ? (
                      replyFor === c.id ? (
                        <form
                          className="ms-9 space-y-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const body = replyDraft.trim();
                            if (!body || pending) return;
                            setPending(true);
                            void Promise.resolve(onReply(c.id, body))
                              .then(() => {
                                setReplyDraft("");
                                setReplyFor(null);
                              })
                              .finally(() => setPending(false));
                          }}
                        >
                          <input
                            autoFocus
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder="Reply…"
                            className="border-input placeholder:text-muted-foreground w-full rounded-md border bg-transparent px-2 py-1.5 text-sm outline-none"
                            aria-label="Reply"
                            disabled={pending}
                          />
                          <div className="flex gap-2">
                            <Button
                              type="submit"
                              size="sm"
                              disabled={pending || !replyDraft.trim()}
                            >
                              Reply
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setReplyFor(null);
                                setReplyDraft("");
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <div className="ms-9">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => setReplyFor(c.id)}
                          >
                            Reply
                          </Button>
                        </div>
                      )
                    ) : null}
                    <Separator />
                  </div>
                );
              })
            )}
          </TabsContent>
          <TabsContent value="analytics" className="mt-0 px-4 py-8">
            <p className="text-muted-foreground text-center text-sm">
              Analytics for this page will appear here.
            </p>
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
