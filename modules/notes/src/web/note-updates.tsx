"use client";

import { useMemo } from "react";
import {
  differenceInCalendarDays,
  format,
  formatDistanceToNow,
  isValid,
  parseISO,
} from "date-fns";
import { ClockIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Button } from "@acme/ui/button";

import type { NoteActivityRow } from "../hooks/use-note-analytics";
import type { Comment } from "../validators/comment";
import type { ProfileLite } from "./discussion-board";
import { discussionInitials } from "./discussion-board";

function relativeOrAbsolute(iso: string) {
  try {
    const d = parseISO(iso);
    if (!isValid(d)) return iso;
    const ageDays = differenceInCalendarDays(new Date(), d);
    if (ageDays <= 2) {
      return formatDistanceToNow(d, { addSuffix: true });
    }
    return format(d, "MMM d, yyyy");
  } catch {
    return iso;
  }
}

type UpdateItem =
  | {
      kind: "comment";
      id: string;
      at: string;
      comment: Comment;
    }
  | {
      kind: "edited";
      id: string;
      at: string;
      actorId: string | null;
    }
  | {
      kind: "created";
      id: string;
      at: string;
      actorId: string | null;
    };

export interface NoteUpdatesProps {
  noteTitle: string;
  currentUserId?: string | null;
  currentUser?: ProfileLite | null;
  profiles?: Record<string, ProfileLite>;
  comments: Comment[];
  activity: NoteActivityRow[];
  createdAt?: string | null;
  createdBy?: string | null;
  onReply?: (parentId: string) => void;
  className?: string;
}

/**
 * Updates tab — Notion-style activity feed (comments + edits).
 */
export function NoteUpdates({
  noteTitle,
  currentUserId,
  profiles = {},
  comments,
  activity,
  createdAt,
  createdBy,
  onReply,
  className,
}: NoteUpdatesProps) {
  const title = noteTitle.trim() || "Untitled";

  const items = useMemo(() => {
    const out: UpdateItem[] = [];
    const roots = comments.filter((c) => !c.parent_id);
    for (const c of roots) {
      out.push({
        kind: "comment",
        id: `c-${c.id}`,
        at: c.created_at,
        comment: c,
      });
    }
    for (const row of activity) {
      if (row.kind === "edited") {
        out.push({
          kind: "edited",
          id: `a-${row.id}`,
          at: row.created_at,
          actorId: row.actor_id,
        });
      }
      if (row.kind === "created") {
        out.push({
          kind: "created",
          id: `a-${row.id}`,
          at: row.created_at,
          actorId: row.actor_id,
        });
      }
    }
    if (createdAt && createdBy && !out.some((i) => i.kind === "created")) {
      out.push({
        kind: "created",
        id: "synthetic-created",
        at: createdAt,
        actorId: createdBy,
      });
    }
    return out.sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
    );
  }, [comments, activity, createdAt, createdBy]);

  if (items.length === 0) {
    return (
      <p className={cn("text-muted-foreground text-sm", className)}>
        No updates yet.
      </p>
    );
  }

  return (
    <ul className={cn("divide-y", className)}>
      {items.map((item) => {
        if (item.kind === "comment") {
          const author = profiles[item.comment.created_by];
          const authorName = author?.display_name?.trim() ?? "Someone";
          const isYou = item.comment.created_by === currentUserId;
          const headline = isYou
            ? "You commented in "
            : `${authorName} commented in `;
          return (
            <li key={item.id} className="flex gap-3 py-4">
              <Avatar className="size-8 shrink-0">
                {author?.avatar_url ? (
                  <AvatarImage src={author.avatar_url} alt="" />
                ) : null}
                <AvatarFallback className="text-[10px]">
                  {discussionInitials(authorName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug">
                  {headline}
                  <span className="font-semibold">{title}</span>
                </p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {relativeOrAbsolute(item.at)}
                  <span className="mx-1">·</span>
                  Notes
                </p>
                <p className="mt-2 text-sm">
                  <span className="text-muted-foreground">{authorName}</span>{" "}
                  <span>{item.comment.body?.trim() ?? "Comment"}</span>
                </p>
                {onReply ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2 h-7 rounded-md px-2.5 text-xs"
                    onClick={() => onReply(item.comment.id)}
                  >
                    Reply
                  </Button>
                ) : null}
              </div>
            </li>
          );
        }

        const actorId = item.actorId;
        const actor = actorId ? profiles[actorId] : null;
        const actorName = actor?.display_name?.trim() ?? "Someone";
        const isYou = actorId === currentUserId;
        const verb = item.kind === "created" ? "created" : "edited";
        const headline = isYou ? `You ${verb} ` : null;

        return (
          <li key={item.id} className="flex gap-3 py-4">
            <Avatar className="size-8 shrink-0">
              {actor?.avatar_url ? (
                <AvatarImage src={actor.avatar_url} alt="" />
              ) : null}
              <AvatarFallback className="text-[10px]">
                {discussionInitials(actorName)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 text-sm leading-snug">
                  {headline ? (
                    <>
                      {headline}
                      <span className="font-semibold">{title}</span>
                    </>
                  ) : (
                    <>
                      <span className="font-semibold">{actorName}</span> {verb}{" "}
                      <span className="font-semibold">{title}</span>
                    </>
                  )}
                </p>
                {item.kind === "edited" ? (
                  <ClockIcon className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
                ) : null}
              </div>
              <p className="text-muted-foreground mt-0.5 text-xs">
                {relativeOrAbsolute(item.at)}
                <span className="mx-1">·</span>
                Notes
              </p>
              {item.kind === "edited" ? (
                <p className="mt-2">
                  <span className="rounded-sm bg-sky-50 px-1 py-0.5 text-sm text-sky-700">
                    {format(parseISO(item.at), "MMMM d, yyyy")} Update
                  </span>
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
