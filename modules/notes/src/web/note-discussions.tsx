"use client";

import type { Comment, Discussion } from "../validators/comment";
import type { DiscussionCommentDraft, ProfileLite } from "./discussion-board";
import { DiscussionBoard } from "./discussion-board";

export type { ProfileLite } from "./discussion-board";

interface NoteDiscussionsProps {
  comments: Comment[];
  discussions?: Discussion[];
  currentUserId?: string;
  currentUser?: ProfileLite | null;
  profiles?: Record<string, ProfileLite>;
  commentsSeenAt?: string | null;
  onAddComment?: (draft: DiscussionCommentDraft) => Promise<void> | void;
  onReply?: (
    parentId: string,
    draft: DiscussionCommentDraft,
  ) => Promise<void> | void;
  onReact?: (commentId: string, emoji: string) => Promise<void> | void;
  onResolve?: (discussionId: string) => Promise<void> | void;
  onEdit?: (commentId: string, body: string) => Promise<void> | void;
  onDelete?: (commentId: string) => Promise<void> | void;
  onCopyLink?: (commentId: string) => void;
  onMarkUnread?: (commentId: string) => void;
  onOpen?: (commentId: string) => void;
  onAcceptSuggestion?: (discussionId: string, suggestionId: string) => void;
  onDeclineSuggestion?: (discussionId: string, suggestionId: string) => void;
  className?: string;
  /** Draft create page: show composer only. */
  draftMode?: boolean;
}

/** In-page discussion board — shared DiscussionBoard primitives. */
export function NoteDiscussions(props: NoteDiscussionsProps) {
  return <DiscussionBoard {...props} title="Discussions" showTitle />;
}
