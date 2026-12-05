"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { format, formatDistanceToNowStrict, isValid, parseISO } from "date-fns";
import {
  AtSignIcon,
  BellOffIcon,
  CheckIcon,
  ChevronDownIcon,
  LinkIcon,
  MoreHorizontalIcon,
  PaperclipIcon,
  PencilIcon,
  ReplyIcon,
  SmilePlusIcon,
  SquareIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import { Checkbox } from "@acme/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@acme/ui/tooltip";

import type { Comment, Discussion } from "../validators/comment";

export interface ProfileLite {
  id: string;
  display_name?: string | null;
  avatar_url?: string | null;
  deactivated?: boolean;
}

export interface DiscussionFilterState {
  types: { comments: boolean; suggestions: boolean };
  status: {
    open: boolean;
    unread: boolean;
    read: boolean;
    resolved: boolean;
  };
  personIds: Set<string> | null;
}

export const DEFAULT_DISCUSSION_FILTER: DiscussionFilterState = {
  types: { comments: true, suggestions: true },
  status: { open: true, unread: true, read: true, resolved: false },
  personIds: null,
};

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

function isCommentUnread(
  comment: Comment,
  currentUserId: string | undefined,
  commentsSeenAt: string | null | undefined,
) {
  if (!currentUserId || comment.created_by === currentUserId) return false;
  const seenMs = commentsSeenAt ? new Date(commentsSeenAt).getTime() : 0;
  return new Date(comment.created_at).getTime() > seenMs;
}

export interface DiscussionComposerProps {
  currentUser?: ProfileLite | null;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  bare?: boolean;
  onSubmit?: (body: string) => Promise<void> | void;
  className?: string;
}

/** Bordered reply/composer field matching the Notion-style discussion UX. */
export function DiscussionComposer({
  currentUser,
  placeholder = "Add a comment...",
  disabled,
  autoFocus,
  bare,
  onSubmit,
  className,
}: DiscussionComposerProps) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const name = currentUser?.display_name?.trim() ?? "You";

  const submit = async () => {
    const body = draft.trim();
    if (!body || onSubmit == null || busy || disabled) return;
    setBusy(true);
    try {
      await onSubmit(body);
      setDraft("");
    } finally {
      setBusy(false);
    }
  };

  if (bare) {
    return (
      <div className={cn("flex items-center gap-2", className)}>
        <Avatar className="size-5 shrink-0">
          {currentUser?.avatar_url ? (
            <AvatarImage src={currentUser.avatar_url} alt="" />
          ) : null}
          <AvatarFallback className="text-[9px]">
            {discussionInitials(name)}
          </AvatarFallback>
        </Avatar>
        <input
          autoFocus={autoFocus}
          className="placeholder:text-muted-foreground min-h-7 min-w-0 flex-1 bg-transparent text-sm outline-none"
          placeholder={placeholder}
          value={draft}
          disabled={Boolean(disabled) || busy || onSubmit == null}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          aria-label={placeholder}
        />
      </div>
    );
  }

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
        disabled={Boolean(disabled) || busy || onSubmit == null}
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
          disabled={!draft.trim() || busy || onSubmit == null}
          aria-label="Send"
          onClick={() => void submit()}
        >
          <ReplyIcon className="size-3.5 rotate-[-90deg]" />
        </Button>
      </div>
    </div>
  );
}

function HoverIconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="text-muted-foreground size-7"
          aria-label={label}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function ReactionPills({
  reactions,
  onReact,
  commentId,
  showAdd,
}: {
  reactions: Record<string, string[]>;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  commentId: string;
  showAdd?: boolean;
}) {
  const entries = Object.entries(reactions).filter(([, users]) => users.length);
  if (!entries.length && !showAdd) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      {entries.map(([emoji, users]) => (
        <button
          key={emoji}
          type="button"
          className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100"
          onClick={() => void onReact?.(commentId, emoji)}
        >
          {emoji} {users.length}
        </button>
      ))}
      {showAdd && onReact ? (
        <button
          type="button"
          className="text-muted-foreground hover:bg-muted inline-flex size-6 items-center justify-center rounded-full border"
          aria-label="Add reaction"
          onClick={() => {
            void onReact(commentId, "😝");
          }}
        >
          <SmilePlusIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Notion-style thread rail: vertical stroke centered under the parent avatar,
 * ending in a small L-curve that points into the View-reply control or Reply
 * composer.
 */
function ThreadRail({
  compact,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute z-0",
        // Center under the parent avatar (size-7 / size-6), leave a hairline
        // gap below the avatar, and stop at the vertical middle of the last
        // thread row (View reply badge or Reply composer avatar).
        compact ? "top-6 left-[11px]" : "top-7 left-[13px]",
        "bottom-3 w-6",
        className,
      )}
      aria-hidden
    >
      <div className="bg-border absolute top-0 bottom-2 left-0 w-px" />
      <div className="border-border absolute bottom-0 left-0 h-2.5 w-6 rounded-bl-[8px] border-b border-l" />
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
  isRoot?: boolean;
  muted?: boolean;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
  onUnresolve?: (discussionId: string) => Promise<void> | void;
  onOpen?: (commentId: string) => void;
  onReply?: (parentId: string, body: string) => Promise<void> | void;
  onEdit?: (commentId: string, body: string) => Promise<void> | void;
  onDelete?: (commentId: string) => Promise<void> | void;
  onCopyLink?: (commentId: string) => void;
  onMarkUnread?: (commentId: string) => void;
  onMuteReplies?: (discussionId: string) => void;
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
  isRoot,
  muted,
  onReact,
  onResolve,
  onOpen,
  onReply,
  onEdit,
  onDelete,
  onCopyLink,
  onMarkUnread,
  onMuteReplies,
}: DiscussionCommentCardProps) {
  const [hover, setHover] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showReplies, setShowReplies] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(comment.body?.trim() ?? "");
  const name = author?.display_name?.trim() ?? "Member";
  const unread = isCommentUnread(comment, currentUserId, commentsSeenAt);
  const reactions = comment.reactions ?? {};
  const isOwn = !!currentUserId && comment.created_by === currentUserId;
  const showToolbar = hover || menuOpen;
  const root = isRoot ?? !comment.parent_id;
  const threadContentPad = compact ? "ps-9" : "ps-10";
  const showCollapsedToggle = root && replies.length > 0 && !showReplies;
  const showExpandedThread =
    root && showReplies && (replies.length > 0 || Boolean(onReply));
  const showRail = showCollapsedToggle || showExpandedThread;

  return (
    <div id={`comment-${comment.id}`} className="group relative">
      {showRail ? <ThreadRail compact={compact} /> : null}

      <div
        className="relative z-[1]"
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => {
          if (!menuOpen) setHover(false);
        }}
      >
        <div className="flex gap-3">
          <Avatar
            className={cn(
              "bg-background shrink-0",
              compact ? "size-6" : "size-7",
            )}
          >
            {author?.avatar_url ? (
              <AvatarImage src={author.avatar_url} alt="" />
            ) : null}
            <AvatarFallback className="text-[10px]">
              {discussionInitials(name)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 pe-10">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-sm font-medium">{name}</span>
              {author?.deactivated ? (
                <Badge
                  variant="neutral"
                  className="rounded-sm px-1.5 py-0 text-[10px]"
                >
                  Deactivated
                </Badge>
              ) : null}
              {discussion?.is_resolved && root ? (
                <Badge
                  variant="success"
                  className="rounded-sm px-1.5 py-0 text-[10px]"
                >
                  Resolved
                </Badge>
              ) : null}
              <span className="text-muted-foreground text-xs">
                {formatCommentWhen(comment.created_at)}
              </span>
              {unread ? (
                <span
                  className="size-2 shrink-0 rounded-full bg-blue-500"
                  aria-label="Unread"
                />
              ) : null}
              {muted ? (
                <span className="text-muted-foreground text-[10px]">Muted</span>
              ) : null}
            </div>

            {editing ? (
              <div className="mt-1 space-y-2">
                <textarea
                  className="border-input bg-background min-h-16 w-full rounded-md border px-2 py-1.5 text-sm outline-none"
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  aria-label="Edit comment"
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={!editDraft.trim() || !onEdit}
                    onClick={() => {
                      void (async () => {
                        await onEdit?.(comment.id, editDraft.trim());
                        setEditing(false);
                      })();
                    }}
                  >
                    Save
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditing(false);
                      setEditDraft(comment.body?.trim() ?? "");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="mt-0.5 text-sm whitespace-pre-wrap">
                {comment.body?.trim() ?? "Comment"}
              </p>
            )}

            <ReactionPills
              reactions={reactions}
              onReact={onReact}
              commentId={comment.id}
              showAdd={!!onReact && !compact}
            />
          </div>
        </div>

        {showToolbar ? (
          <div className="bg-background absolute end-0 top-0 z-10 flex items-center rounded-md border shadow-sm">
            <TooltipProvider delayDuration={200}>
              {root && onReply ? (
                <HoverIconButton
                  label="Reply"
                  onClick={() => {
                    setShowReplies(true);
                    requestAnimationFrame(() => {
                      const el = document.getElementById(
                        `comment-${comment.id}`,
                      );
                      el?.querySelector<HTMLInputElement>(
                        "input[aria-label='Reply...']",
                      )?.focus();
                    });
                  }}
                >
                  <ReplyIcon className="size-3.5" />
                </HoverIconButton>
              ) : null}
              {onReact ? (
                <HoverIconButton
                  label="Add reaction"
                  onClick={() => {
                    void onReact(comment.id, "😝");
                  }}
                >
                  <SmilePlusIcon className="size-3.5" />
                </HoverIconButton>
              ) : null}
              {root && discussion && onResolve ? (
                <HoverIconButton
                  label={discussion.is_resolved ? "Reopen" : "Resolve"}
                  onClick={() => void onResolve(discussion.id)}
                >
                  <CheckIcon className="size-3.5" />
                </HoverIconButton>
              ) : null}
              <DropdownMenu
                open={menuOpen}
                onOpenChange={(open) => {
                  setMenuOpen(open);
                  if (!open) setHover(false);
                }}
              >
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground size-7"
                    aria-label="More actions"
                  >
                    <MoreHorizontalIcon className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {root ? (
                    <DropdownMenuItem
                      onSelect={() => onMarkUnread?.(comment.id)}
                    >
                      <SquareIcon />
                      Mark as unread
                    </DropdownMenuItem>
                  ) : null}
                  {isOwn && onEdit ? (
                    <DropdownMenuItem
                      onSelect={() => {
                        setEditDraft(comment.body?.trim() ?? "");
                        setEditing(true);
                      }}
                    >
                      <PencilIcon />
                      Edit
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onSelect={() => onCopyLink?.(comment.id)}>
                    <LinkIcon />
                    Copy link
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {discussion && onMuteReplies ? (
                    <DropdownMenuItem
                      onSelect={() => onMuteReplies(discussion.id)}
                    >
                      <BellOffIcon />
                      Mute replies
                    </DropdownMenuItem>
                  ) : null}
                  {isOwn && onDelete ? (
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => void onDelete(comment.id)}
                    >
                      <Trash2Icon />
                      Delete
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </TooltipProvider>
          </div>
        ) : null}
      </div>

      {showCollapsedToggle ? (
        <div className={cn("relative z-[1] mt-2", threadContentPad)}>
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs"
            onClick={() => setShowReplies(true)}
          >
            <span className="bg-muted inline-flex size-5 items-center justify-center rounded-full text-[10px] font-medium">
              {replies.length}
            </span>
            <span>View {replies.length === 1 ? "reply" : "replies"}</span>
          </button>
        </div>
      ) : null}

      {showExpandedThread ? (
        <div className={cn("relative z-[1] mt-2 space-y-3", threadContentPad)}>
          {replies.length > 0 ? (
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs"
              onClick={() => setShowReplies(false)}
            >
              <ChevronDownIcon className="size-3.5" />
              Hide {replies.length === 1 ? "reply" : "replies"}
            </button>
          ) : null}
          {replies.length > 0 ? (
            <ul className="space-y-3">
              {replies.map((reply) => (
                <li key={reply.id}>
                  <DiscussionCommentCard
                    comment={reply}
                    author={profiles[reply.created_by]}
                    currentUserId={currentUserId}
                    commentsSeenAt={commentsSeenAt}
                    profiles={profiles}
                    discussion={discussion}
                    currentUser={currentUser}
                    compact
                    isRoot={false}
                    muted={muted}
                    onReact={onReact}
                    onOpen={onOpen}
                    onReply={onReply}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onCopyLink={onCopyLink}
                    onMarkUnread={onMarkUnread}
                    onMuteReplies={onMuteReplies}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          {onReply ? (
            <DiscussionComposer
              currentUser={currentUser}
              placeholder="Reply..."
              bare
              onSubmit={async (body) => {
                await onReply(comment.id, body);
                setShowReplies(true);
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function DiscussionFilterMenu({
  filter,
  onChange,
  people,
  currentUserId,
}: {
  filter: DiscussionFilterState;
  onChange: (next: DiscussionFilterState) => void;
  people: ProfileLite[];
  currentUserId?: string;
}) {
  const toggleType = (key: keyof DiscussionFilterState["types"]) => {
    onChange({
      ...filter,
      types: { ...filter.types, [key]: !filter.types[key] },
    });
  };
  const toggleStatus = (key: keyof DiscussionFilterState["status"]) => {
    onChange({
      ...filter,
      status: { ...filter.status, [key]: !filter.status[key] },
    });
  };
  const anyone = filter.personIds === null;
  const toggleAnyone = () => {
    onChange({ ...filter, personIds: anyone ? new Set() : null });
  };
  const togglePerson = (id: string) => {
    if (filter.personIds === null) {
      onChange({ ...filter, personIds: new Set([id]) });
      return;
    }
    const next = new Set(filter.personIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({
      ...filter,
      personIds: next.size === 0 ? new Set() : next,
    });
  };

  const row = (checked: boolean, label: ReactNode, onToggle: () => void) => (
    <DropdownMenuItem
      className="gap-2"
      onSelect={(e) => {
        e.preventDefault();
        onToggle();
      }}
    >
      <Checkbox
        checked={checked}
        className="pointer-events-none"
        tabIndex={-1}
        aria-hidden
      />
      {label}
    </DropdownMenuItem>
  );

  return (
    <DropdownMenuContent align="end" className="w-56">
      <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
        Type
      </DropdownMenuLabel>
      {row(filter.types.comments, "Comments", () => toggleType("comments"))}
      {row(filter.types.suggestions, "Suggestions", () =>
        toggleType("suggestions"),
      )}
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
        Status
      </DropdownMenuLabel>
      {row(filter.status.open, "Open", () => toggleStatus("open"))}
      {row(filter.status.unread, "Unread", () => toggleStatus("unread"))}
      {row(filter.status.read, "Read", () => toggleStatus("read"))}
      {row(filter.status.resolved, "Resolved", () => toggleStatus("resolved"))}
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
        Person
      </DropdownMenuLabel>
      {row(
        anyone,
        <span className="flex items-center gap-2">
          <UsersIcon className="text-muted-foreground size-4" />
          Anyone
        </span>,
        toggleAnyone,
      )}
      {people.map((p) => {
        const label = p.display_name?.trim() ?? "Member";
        const you = p.id === currentUserId ? " (You)" : "";
        const checked = filter.personIds?.has(p.id) ?? false;
        return (
          <DropdownMenuItem
            key={p.id}
            className="gap-2"
            onSelect={(e) => {
              e.preventDefault();
              togglePerson(p.id);
            }}
          >
            <Checkbox
              checked={checked}
              className="pointer-events-none"
              tabIndex={-1}
              aria-hidden
            />
            <Avatar className="size-5">
              {p.avatar_url ? <AvatarImage src={p.avatar_url} alt="" /> : null}
              <AvatarFallback className="text-[9px]">
                {discussionInitials(label)}
              </AvatarFallback>
            </Avatar>
            <span className="truncate">
              {label}
              {you}
            </span>
          </DropdownMenuItem>
        );
      })}
    </DropdownMenuContent>
  );
}

export function PageNotificationSettingsMenu({
  value,
  onChange,
}: {
  value: "all" | "important" | "mentions";
  onChange: (next: "all" | "important" | "mentions") => void;
}) {
  const options = [
    {
      value: "all" as const,
      label: "All updates",
      description: "All comments and property changes.",
    },
    { value: "important" as const, label: "All comments" },
    { value: "mentions" as const, label: "Replies and @mentions" },
  ];
  return (
    <DropdownMenuContent align="end" className="w-64">
      <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
        Page notification settings
      </DropdownMenuLabel>
      {options.map((opt) => (
        <DropdownMenuItem
          key={opt.value}
          className="items-start gap-2 py-2"
          onSelect={() => onChange(opt.value)}
        >
          <div className="min-w-0 flex-1">
            <div className="text-sm">{opt.label}</div>
            {"description" in opt && opt.description ? (
              <div className="text-muted-foreground text-xs">
                {opt.description}
              </div>
            ) : null}
          </div>
          {value === opt.value ? (
            <CheckIcon className="mt-0.5 size-4 shrink-0" />
          ) : (
            <span className="size-4 shrink-0" />
          )}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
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
  /** Section element id. Pass `null` to omit (e.g. docked panel clone). */
  sectionId?: string | null;
  draftMode?: boolean;
  className?: string;
  filter?: DiscussionFilterState;
  onAddComment?: (body: string) => Promise<void> | void;
  onReply?: (parentId: string, body: string) => Promise<void> | void;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
  onEdit?: (commentId: string, body: string) => Promise<void> | void;
  onDelete?: (commentId: string) => Promise<void> | void;
  onCopyLink?: (commentId: string) => void;
  onMarkUnread?: (commentId: string) => void;
  onMuteReplies?: (discussionId: string) => void;
  onOpen?: (commentId: string) => void;
  headerActions?: ReactNode;
  mutedDiscussionIds?: Set<string>;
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
  sectionId = "discussions",
  draftMode,
  className,
  filter = DEFAULT_DISCUSSION_FILTER,
  onAddComment,
  onReply,
  onReact,
  onResolve,
  onEdit,
  onDelete,
  onCopyLink,
  onMarkUnread,
  onMuteReplies,
  onOpen,
  headerActions,
  mutedDiscussionIds,
}: DiscussionBoardProps) {
  const discussionById = useMemo(() => {
    const map = new Map<string, Discussion>();
    for (const d of discussions) map.set(d.id, d);
    return map;
  }, [discussions]);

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

  const visibleRoots = useMemo(() => {
    if (!filter.types.comments) return [];
    return roots.roots.filter((c) => {
      const discussion = discussionById.get(c.discussion_id);
      const resolved = !!discussion?.is_resolved;
      if (resolved) {
        if (!filter.status.resolved) return false;
      } else if (!filter.status.open) {
        return false;
      } else {
        const unread = isCommentUnread(c, currentUserId, commentsSeenAt);
        if (unread && !filter.status.unread) return false;
        if (!unread && !filter.status.read) return false;
      }

      if (filter.personIds !== null) {
        const authors = new Set<string>([c.created_by]);
        for (const r of comments) {
          if (r.parent_id === c.id) authors.add(r.created_by);
        }
        for (const id of filter.personIds) {
          if (authors.has(id)) return true;
        }
        return false;
      }
      return true;
    });
  }, [
    roots.roots,
    filter,
    discussionById,
    currentUserId,
    commentsSeenAt,
    comments,
  ]);

  return (
    <section id={sectionId ?? undefined} className={cn("space-y-4", className)}>
      {showTitle || headerActions ? (
        <div className="flex items-center gap-2">
          {showTitle ? (
            <h2 className="text-muted-foreground text-sm font-medium">
              {title}
            </h2>
          ) : null}
          {headerActions ? (
            <div className="ms-auto flex items-center gap-1">
              {headerActions}
            </div>
          ) : null}
        </div>
      ) : null}

      <ul className="space-y-4">
        {visibleRoots.map((c) => {
          const replies = comments.filter((r) => r.parent_id === c.id);
          const discussion = discussionById.get(c.discussion_id);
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
                isRoot
                muted={!!discussion && mutedDiscussionIds?.has(discussion.id)}
                onReact={onReact}
                onResolve={onResolve}
                onOpen={onOpen}
                onReply={onReply}
                onEdit={onEdit}
                onDelete={onDelete}
                onCopyLink={onCopyLink}
                onMarkUnread={onMarkUnread}
                onMuteReplies={onMuteReplies}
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
