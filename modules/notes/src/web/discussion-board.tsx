"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { format, formatDistanceToNowStrict, isValid, parseISO } from "date-fns";
import {
  AtSignIcon,
  CheckIcon,
  ChevronDownIcon,
  MoreHorizontalIcon,
  PaperclipIcon,
  ReplyIcon,
  SmilePlusIcon,
  SplitSquareHorizontalIcon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Button } from "@acme/ui/button";

import type { Comment, Discussion } from "../validators/comment";

export interface ProfileLite {
  id: string;
  display_name?: string | null;
  avatar_url?: string | null;
}

const QUICK_EMOJIS = ["👍", "😍", "😝", "🎉", "🔥"] as const;

export function discussionInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function formatCommentWhen(iso: string) {
  try {
    const d = parseISO(iso);
    if (!isValid(d)) return iso;
    const ageMs = Date.now() - d.getTime();
    if (ageMs < 1000 * 60 * 60 * 24 * 2) {
      return formatDistanceToNowStrict(d, { addSuffix: false });
    }
    return format(d, "MM/dd/yyyy");
  } catch {
    return iso;
  }
}

export interface DiscussionComposerProps {
  currentUser?: ProfileLite | null;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onSubmit?: (body: string) => Promise<void> | void;
  className?: string;
}

/** Bordered reply/composer field matching the Notion-style discussion UX. */
export function DiscussionComposer({
  currentUser,
  placeholder = "Add a comment...",
  disabled,
  autoFocus,
  onSubmit,
  className,
}: DiscussionComposerProps) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const name = currentUser?.display_name?.trim() ?? "You";

  const submit = async () => {
    const body = draft.trim();
    if (!body || !onSubmit || busy || disabled) return;
    setBusy(true);
    try {
      await onSubmit(body);
      setDraft("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "border-input bg-background flex items-center gap-2 rounded-lg border px-2 py-1.5",
        className,
      )}
    >
      <Avatar className="size-6 shrink-0">
        {currentUser?.avatar_url ? (
          <AvatarImage src={currentUser.avatar_url} alt="" />
        ) : null}
        <AvatarFallback className="text-[10px]">
          {discussionInitials(name)}
        </AvatarFallback>
      </Avatar>
      <input
        autoFocus={autoFocus}
        className="placeholder:text-muted-foreground min-h-7 min-w-0 flex-1 bg-transparent text-sm outline-none"
        placeholder={placeholder}
        value={draft}
        disabled={disabled || busy || !onSubmit}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
        }}
        aria-label={placeholder}
      />
      <div className="text-muted-foreground flex shrink-0 items-center gap-0.5">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          disabled
          aria-label="Attach"
        >
          <PaperclipIcon className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          disabled
          aria-label="Mention"
        >
          <AtSignIcon className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={cn(
            "size-7 rounded-full",
            draft.trim()
              ? "bg-primary text-primary-foreground hover:bg-primary/90"
              : "",
          )}
          disabled={!draft.trim() || busy || !onSubmit}
          aria-label="Send"
          onClick={() => void submit()}
        >
          <ReplyIcon className="size-3.5 rotate-[-90deg]" />
        </Button>
      </div>
    </div>
  );
}

export interface DiscussionCommentCardProps {
  comment: Comment;
  author?: ProfileLite | null;
  currentUserId?: string;
  commentsSeenAt?: string | null;
  replies?: Comment[];
  profiles?: Record<string, ProfileLite>;
  discussion?: Discussion;
  currentUser?: ProfileLite | null;
  compact?: boolean;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
  onOpen?: (commentId: string) => void;
  onReply?: (parentId: string, body: string) => Promise<void> | void;
}

export function DiscussionCommentCard({
  comment,
  author,
  currentUserId,
  commentsSeenAt,
  replies = [],
  profiles = {},
  discussion,
  currentUser,
  compact,
  onReact,
  onResolve,
  onOpen,
  onReply,
}: DiscussionCommentCardProps) {
  const [hover, setHover] = useState(false);
  const [showReplies, setShowReplies] = useState(true);
  const [replyOpen, setReplyOpen] = useState(false);
  const name = author?.display_name?.trim() ?? "Member";
  const seenMs = commentsSeenAt ? new Date(commentsSeenAt).getTime() : 0;
  const unread =
    !!currentUserId &&
    comment.created_by !== currentUserId &&
    new Date(comment.created_at).getTime() > seenMs;
  const reactions = comment.reactions ?? {};

  return (
    <div
      className="group relative"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className="flex gap-3">
        <Avatar className={cn("shrink-0", compact ? "size-6" : "size-7")}>
          {author?.avatar_url ? (
            <AvatarImage src={author.avatar_url} alt="" />
          ) : null}
          <AvatarFallback className="text-[10px]">
            {discussionInitials(name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-sm font-medium">{name}</span>
            <span className="text-muted-foreground text-xs">
              {formatCommentWhen(comment.created_at)}
            </span>
            {unread ? (
              <span
                className="size-2 shrink-0 rounded-full bg-blue-500"
                aria-label="Unread"
              />
            ) : null}
          </div>
          <p className="mt-0.5 text-sm whitespace-pre-wrap">
            {comment.body?.trim() ?? "Comment"}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {Object.entries(reactions).map(([emoji, users]) =>
              users.length ? (
                <button
                  key={emoji}
                  type="button"
                  className="bg-muted hover:bg-muted/80 rounded-full px-2 py-0.5 text-xs"
                  onClick={() => void onReact?.(comment.id, emoji)}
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
                  if (emoji) void onReact(comment.id, emoji);
                }}
              >
                <SmilePlusIcon className="size-3.5" />
              </button>
            ) : null}
          </div>

          {replies.length > 0 ? (
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground mt-2 inline-flex items-center gap-1 text-xs"
              onClick={() => setShowReplies((v) => !v)}
            >
              <ChevronDownIcon
                className={cn(
                  "size-3.5 transition-transform",
                  !showReplies && "-rotate-90",
                )}
              />
              {showReplies
                ? `Hide ${replies.length === 1 ? "reply" : "replies"}`
                : `Show ${replies.length} ${replies.length === 1 ? "reply" : "replies"}`}
            </button>
          ) : null}

          {showReplies && replies.length > 0 ? (
            <ul className="mt-3 space-y-3 border-l pl-3">
              {replies.map((reply) => (
                <li key={reply.id}>
                  <DiscussionCommentCard
                    comment={reply}
                    author={profiles[reply.created_by]}
                    currentUserId={currentUserId}
                    commentsSeenAt={commentsSeenAt}
                    profiles={profiles}
                    currentUser={currentUser}
                    compact
                    onReact={onReact}
                    onOpen={onOpen}
                    onReply={onReply}
                  />
                </li>
              ))}
            </ul>
          ) : null}

          {replyOpen && onReply ? (
            <DiscussionComposer
              className="mt-3"
              currentUser={currentUser}
              placeholder="Reply..."
              autoFocus
              onSubmit={async (body) => {
                await onReply(comment.id, body);
                setReplyOpen(false);
                setShowReplies(true);
              }}
            />
          ) : null}
        </div>
      </div>

      {hover ? (
        <div className="bg-popover absolute end-0 top-0 z-10 flex items-center gap-0.5 rounded-md border px-1 py-0.5 shadow-sm">
          {onOpen ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-[10px] font-semibold tracking-wide uppercase"
              onClick={() => onOpen(comment.id)}
            >
              <SplitSquareHorizontalIcon className="size-3.5" />
              Open
            </Button>
          ) : null}
          {onReply ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label="Reply"
              onClick={() => setReplyOpen(true)}
            >
              <ReplyIcon className="size-3.5" />
            </Button>
          ) : null}
          {onReact ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label="React"
              onClick={() => void onReact(comment.id, "😍")}
            >
              <SmilePlusIcon className="size-3.5" />
            </Button>
          ) : null}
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
    </div>
  );
}

export interface DiscussionBoardProps {
  comments: Comment[];
  discussions?: Discussion[];
  currentUserId?: string;
  currentUser?: ProfileLite | null;
  profiles?: Record<string, ProfileLite>;
  commentsSeenAt?: string | null;
  title?: string;
  showTitle?: boolean;
  draftMode?: boolean;
  className?: string;
  onAddComment?: (body: string) => Promise<void> | void;
  onReply?: (parentId: string, body: string) => Promise<void> | void;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
  onOpen?: (commentId: string) => void;
  headerActions?: ReactNode;
}

/**
 * Shared in-page + side-panel discussion board (Notion-style threads).
 */
export function DiscussionBoard({
  comments,
  discussions = [],
  currentUserId,
  currentUser,
  profiles = {},
  commentsSeenAt,
  title = "Discussions",
  showTitle = true,
  draftMode,
  className,
  onAddComment,
  onReply,
  onReact,
  onResolve,
  onOpen,
  headerActions,
}: DiscussionBoardProps) {
  const roots = useMemo(() => {
    const byParent = new Map<string | null, Comment[]>();
    for (const c of comments) {
      const key = c.parent_id ?? null;
      const list = byParent.get(key) ?? [];
      list.push(c);
      byParent.set(key, list);
    }
    for (const list of byParent.values()) {
      list.sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );
    }
    return { roots: byParent.get(null) ?? [], byParent };
  }, [comments]);

  return (
    <section id="discussions" className={cn("space-y-4", className)}>
      {showTitle || headerActions ? (
        <div className="flex items-center gap-2">
          {showTitle ? (
            <h2 className="text-muted-foreground text-sm font-medium">
              {title}
            </h2>
          ) : null}
          {headerActions ? (
            <div className="ms-auto flex items-center gap-1">{headerActions}</div>
          ) : null}
        </div>
      ) : null}

      <ul className="space-y-4">
        {roots.roots.map((c) => {
          const replies = comments.filter((r) => r.parent_id === c.id);
          const discussion = discussions.find((d) => d.id === c.discussion_id);
          return (
            <li key={c.id}>
              <DiscussionCommentCard
                comment={c}
                author={profiles[c.created_by]}
                currentUserId={currentUserId}
                commentsSeenAt={commentsSeenAt}
                replies={replies}
                profiles={profiles}
                discussion={discussion}
                currentUser={currentUser}
                onReact={onReact}
                onResolve={onResolve}
                onOpen={onOpen}
                onReply={onReply}
              />
            </li>
          );
        })}
      </ul>

      {!draftMode || onAddComment ? (
        <DiscussionComposer
          currentUser={currentUser}
          disabled={draftMode && !onAddComment}
          onSubmit={onAddComment}
        />
      ) : (
        <DiscussionComposer currentUser={currentUser} disabled />
      )}
    </section>
  );
}
