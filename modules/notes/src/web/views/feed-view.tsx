"use client";

import Link from "next/link";
import {
  CopyIcon,
  MoreHorizontalIcon,
  SmilePlusIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "@acme/ui/toast";

import { cn } from "@acme/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";

import type { Note } from "../../validators/note";
import type { NotesViewContext } from "./types";
import { useNoteAuthors } from "../../hooks/use-note-authors";
import { useDeleteNote } from "../../hooks/use-notes";
import { formatFeedDate, noteWasEdited, platePreviewLines } from "./helpers";

/**
 * Notion-style Feed view (UX from the saved Notes feed export / public DB).
 * Cards: avatar · author · MM/DD/YYYY [(Edited)] · large title · body preview
 * (max-height clipped) · hover React / more actions. Original implementation —
 * no third-party CSS/JS copied.
 */
export function FeedView({
  filteredNotes,
  currentUserId,
  onOpenNote,
}: NotesViewContext) {
  const authors = useNoteAuthors(filteredNotes.map((n) => n.created_by));
  const deleteNote = useDeleteNote();

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-3 pb-10">
      {filteredNotes.map((note) => (
        <FeedCard
          key={note.id}
          note={note}
          author={authors.data?.[note.created_by]}
          currentUserId={currentUserId}
          onOpen={() => onOpenNote(note.id)}
          onDelete={() => void deleteNote.mutateAsync(note.id)}
        />
      ))}
      {filteredNotes.length === 0 ? (
        <p className="text-muted-foreground py-12 text-center text-sm">
          Nothing in this feed yet.
        </p>
      ) : null}
    </div>
  );
}

function FeedCard({
  note,
  author,
  currentUserId,
  onOpen,
  onDelete,
}: {
  note: Note;
  author?: { display_name: string | null; avatar_url: string | null };
  currentUserId?: string;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const isYou = currentUserId && note.created_by === currentUserId;
  const trimmedName = author?.display_name?.trim();
  let name = trimmedName ?? "";
  if (!name) name = isYou ? "You" : "Someone";
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const edited = noteWasEdited(note);
  const preview = platePreviewLines(note.content);
  const dateLabel = formatFeedDate(note.updated_at || note.created_at);

  return (
    <article
      className={cn(
        "group bg-card relative rounded-lg border",
        "hover:border-foreground/15 transition-colors",
      )}
    >
      <div className="absolute top-3 right-3 z-10 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="text-muted-foreground size-8"
          aria-label="React"
          onClick={(e) => {
            e.stopPropagation();
            toast.message("Reactions coming soon");
          }}
        >
          <SmilePlusIcon className="size-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="text-muted-foreground size-8"
              aria-label="More actions"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontalIcon className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => {
                void navigator.clipboard.writeText(
                  `${window.location.origin}/a/notes/${note.id}`,
                );
                toast.success("Link copied");
              }}
            >
              <CopyIcon className="size-4" />
              Copy link
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/a/notes/${note.id}#discussions`}>Comment</Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={onDelete}
            >
              <Trash2Icon className="size-4" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <header className="flex items-center gap-2 px-4 pt-4 pb-2">
        <Avatar className="size-7 shrink-0" aria-label={name}>
          {author?.avatar_url ? (
            <AvatarImage src={author.avatar_url} alt="" />
          ) : null}
          <AvatarFallback className="text-[10px]">
            {initials || "?"}
          </AvatarFallback>
        </Avatar>
        <div className="text-muted-foreground flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-foreground truncate font-medium">{name}</span>
          <span className="tabular-nums">
            {dateLabel}
            {edited ? (
              <span className="text-muted-foreground/80"> (Edited)</span>
            ) : null}
          </span>
        </div>
      </header>

      <Button
        type="button"
        variant="ghost"
        onClick={onOpen}
        className="h-auto w-full justify-start px-[30px] pt-1 pb-5"
      >
        <h3 className="text-foreground mb-2 text-[26px] leading-none font-semibold tracking-tight">
          {note.title}
        </h3>
        {preview ? (
          <div className="relative max-h-[500px] overflow-hidden">
            <p className="text-foreground/80 text-sm leading-relaxed whitespace-pre-wrap">
              {preview}
            </p>
            <div
              aria-hidden
              className="from-card pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t to-transparent"
            />
          </div>
        ) : null}
      </Button>

      <div className="border-border/60 flex items-center gap-2 border-t px-4 py-2.5">
        <Avatar className="size-6 shrink-0">
          {author?.avatar_url && isYou ? (
            <AvatarImage src={author.avatar_url} alt="" />
          ) : null}
          <AvatarFallback className="text-[9px]">
            {isYou ? initials : "+"}
          </AvatarFallback>
        </Avatar>
        <Link
          href={`/a/notes/${note.id}#discussions`}
          className="text-muted-foreground hover:text-foreground flex-1 text-sm transition-colors"
        >
          Add a comment…
        </Link>
      </div>
    </article>
  );
}
