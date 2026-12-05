"use client";

import { useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import {
  CheckIcon,
  MoreHorizontalIcon,
  ReplyIcon,
  SmilePlusIcon,
  SplitSquareHorizontalIcon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Avatar, AvatarFallback } from "@acme/ui/avatar";
import { Button } from "@acme/ui/button";

import type { Comment, Discussion } from "../validators/comment";

export interface ProfileLite {
  id: string;
  display_name?: string | null;
  avatar_url?: string | null;
}

interface NoteDiscussionsProps {
  comments: Comment[];
  discussions?: Discussion[];
  currentUserId?: string;
  currentUser?: ProfileLite | null;
  profiles?: Record<string, ProfileLite>;
  commentsSeenAt?: string | null;
  onAddComment?: (body: string) => Promise<void> | void;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
  onOpen?: (commentId: string) => void;
  className?: string;
  /** Draft create page: show composer only. */
  draftMode?: boolean;
}

const QUICK_EMOJIS = ["👍", "😍", "😝", "🎉", "🔥"];

export function NoteDiscussions({
  comments,
  discussions = [],
  currentUserId,
  currentUser,
  profiles = {},
  commentsSeenAt,
  onAddComment,
  onReact,
  onResolve,
  onOpen,
  className,
  draftMode,
}: NoteDiscussionsProps) {
  const [draft, setDraft] = useState("");
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seenMs = commentsSeenAt ? new Date(commentsSeenAt).getTime() : 0;

  const submit = async () => {
    const body = draft.trim();
    if (!body || !onAddComment || busy) return;
    setBusy(true);
    try {
      await onAddComment(body);
      setDraft("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="discussions" className={cn("space-y-3", className)}>
      <h2 className="text-muted-foreground text-sm font-medium">Discussions</h2>
      <ul className="space-y-3">
        {comments.map((c) => {
          const author = profiles[c.created_by];
          const name = author?.display_name?.trim() ?? "Member";
          const unread =
            !!currentUserId &&
            c.created_by !== currentUserId &&
            new Date(c.created_at).getTime() > seenMs;
          const reactions = c.reactions ?? {};
          const discussion = discussions.find((d) => d.id === c.discussion_id);
          return (
            <li
              key={c.id}
              className="group relative flex gap-3"
              onMouseEnter={() => setHoverId(c.id)}
              onMouseLeave={() => setHoverId((id) => (id === c.id ? null : id))}
            >
              <Avatar className="size-7">
                <AvatarFallback className="text-xs">
                  {initials(name)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{name}</span>
                  <span className="text-muted-foreground text-xs">
                    {formatDistanceToNowStrict(new Date(c.created_at), {
                      addSuffix: false,
                    })}
                  </span>
                  {unread ? (
                    <span
                      className="ms-auto size-2 shrink-0 rounded-full bg-blue-500"
                      aria-label="Unread"
                    />
                  ) : null}
                </div>
                <p className="text-sm whitespace-pre-wrap">
                  {c.body?.trim() ?? "Comment"}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {Object.entries(reactions).map(([emoji, users]) =>
                    users.length ? (
                      <button
                        key={emoji}
                        type="button"
                        className="bg-primary/15 hover:bg-primary/25 rounded-full px-2 py-0.5 text-xs"
                        onClick={() => void onReact?.(c.id, emoji)}
                      >
                        {emoji} {users.length}
                      </button>
                    ) : null,
                  )}
                  {onReact ? (
                    <button
                      type="button"
                      className="text-muted-foreground hover:bg-muted rounded-full p-1"
                      aria-label="Add reaction"
                      onClick={() => {
                        const emoji = QUICK_EMOJIS[0];
                        if (emoji) void onReact(c.id, emoji);
                      }}
                    >
                      <SmilePlusIcon className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
              {hoverId === c.id ? (
                <div className="bg-popover absolute end-0 top-0 z-10 flex items-center gap-0.5 rounded-md border px-1 py-0.5 shadow-sm">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-1.5 text-[10px] font-semibold tracking-wide uppercase"
                    onClick={() => onOpen?.(c.id)}
                  >
                    <SplitSquareHorizontalIcon className="size-3.5" />
                    OPEN
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label="Reply"
                    onClick={() => setDraft(`@${name} `)}
                  >
                    <ReplyIcon className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label="React"
                    onClick={() => void onReact?.(c.id, "😍")}
                  >
                    <SmilePlusIcon className="size-3.5" />
                  </Button>
                  {discussion && onResolve ? (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label="Resolve"
                      onClick={() => void onResolve(discussion.id)}
                    >
                      <CheckIcon className="size-3.5" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label="More"
                  >
                    <MoreHorizontalIcon className="size-3.5" />
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="flex items-start gap-3">
        <Avatar className="size-7">
          <AvatarFallback className="text-xs">
            {initials(currentUser?.display_name?.trim() ?? "You")}
          </AvatarFallback>
        </Avatar>
        <input
          className="placeholder:text-muted-foreground min-h-7 flex-1 bg-transparent text-sm outline-none"
          placeholder="Add a comment..."
          value={draft}
          disabled={draftMode && !onAddComment}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          aria-label="Add a comment…"
        />
      </div>
    </section>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}
