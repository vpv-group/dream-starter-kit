"use client";

import {
  FileTextIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";

import type { NotesViewContext } from "./types";
import { useCreateNote, useDeleteNote } from "../../hooks/use-notes";
import {
  noteEffectiveStatus,
  platePreviewLines,
  statusBadgeVariant,
  statusLabel,
} from "./helpers";

/**
 * Notion-style Gallery view (UX from the saved Gallery View export).
 * CSS grid `minmax(260px, 1fr)` · ~222px muted cover · title bar ·
 * hover edit/more. Cover uses page-content preview (or icon) — no licensed
 * assets copied.
 */
export function GalleryView({
  filteredNotes,
  workspaceId,
  folderId,
  onOpenNote,
  showIcon,
  config,
}: NotesViewContext) {
  const createNote = useCreateNote();
  const deleteNote = useDeleteNote();
  const showPageIcon = config.showPageIcon ?? showIcon;

  return (
    <div
      className="grid gap-4 pt-2"
      style={{
        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
      }}
    >
      {filteredNotes.map((note) => {
        const status = noteEffectiveStatus(note);
        const preview = platePreviewLines(note.content, 8, 280);
        return (
          <article
            key={note.id}
            className={cn(
              "bg-card group relative flex cursor-pointer flex-col overflow-hidden rounded-[10px] border shadow-sm",
              "hover:bg-accent/30 transition-colors",
            )}
            onClick={() => onOpenNote(note.id)}
          >
            <div className="bg-muted/50 relative h-[222px] overflow-hidden border-b px-2 pt-2">
              {note.cover_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={note.cover_url}
                  alt=""
                  className="absolute inset-0 size-full object-cover"
                />
              ) : preview ? (
                <p className="text-muted-foreground/80 line-clamp-9 px-1 pt-2 text-[11px] leading-relaxed whitespace-pre-wrap">
                  {preview}
                </p>
              ) : (
                <div className="flex h-full items-center justify-center pb-2">
                  {showPageIcon && note.icon ? (
                    <span className="text-5xl leading-none">{note.icon}</span>
                  ) : (
                    <FileTextIcon className="text-muted-foreground/40 size-12" />
                  )}
                </div>
              )}

              <div className="absolute top-2 right-2 z-10 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  className="size-7 shadow-sm"
                  aria-label="Edit"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenNote(note.id);
                  }}
                >
                  <PencilIcon className="size-3.5" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      className="size-7 shadow-sm"
                      aria-label="More"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MoreHorizontalIcon className="size-3.5" />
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
                      Copy link
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => void deleteNote.mutateAsync(note.id)}
                    >
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            <div className="flex items-start gap-2 px-2.5 py-2">
              {showPageIcon && note.icon ? (
                <span className="mt-0.5 text-base leading-none">
                  {note.icon}
                </span>
              ) : null}
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[15px] leading-snug font-medium">
                  {note.title}
                </h3>
                {status !== "no_status" ? (
                  <Badge
                    variant={statusBadgeVariant(status)}
                    className="mt-1.5 text-[10px]"
                  >
                    {statusLabel(status)}
                  </Badge>
                ) : null}
              </div>
            </div>
          </article>
        );
      })}

      <button
        type="button"
        className={cn(
          "border-border/80 text-muted-foreground hover:bg-muted/40 hover:text-foreground",
          "flex min-h-[280px] flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed",
        )}
        onClick={() => {
          void createNote
            .mutateAsync({
              workspaceId,
              folderId,
              title: "Untitled",
            })
            .then((row) => onOpenNote(row.id));
        }}
      >
        <PlusIcon className="size-5 opacity-70" />
        <span className="text-sm">New page</span>
      </button>

      {filteredNotes.length === 0 ? null : null}
    </div>
  );
}
