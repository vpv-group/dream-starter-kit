"use client";

import { useRouter } from "next/navigation";
import {
  CopyIcon,
  FileTextIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "@acme/ui/toast";

import { cn } from "@acme/ui";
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
import { useCreateNote, useDeleteNote } from "../../hooks/use-notes";

/**
 * Notion-style List view (UX from the saved List View export).
 * Compact ~30px rows · page icon · title · hover actions · New page.
 * Built with shadcn Button / DropdownMenu and theme tokens (light/dark).
 */
export function ListView({
  filteredNotes,
  workspaceId,
  folderId,
  onOpenNote,
  showIcon,
}: NotesViewContext) {
  const router = useRouter();
  const createNote = useCreateNote();
  const deleteNote = useDeleteNote();

  const duplicate = async (note: Note) => {
    const row = await createNote.mutateAsync({
      workspaceId,
      folderId: note.folder_id,
      title: `${note.title} (copy)`,
      content: note.content,
      icon: note.icon,
      visibility: note.visibility,
      status: note.status,
      priority: note.priority,
      dueAt: note.due_at ?? null,
      startAt: note.start_at ?? null,
    });
    onOpenNote(row.id);
  };

  return (
    <div className="flex flex-col py-1 pb-24">
      {filteredNotes.map((note) => (
        <div
          key={note.id}
          className="group hover:bg-muted/60 relative my-px flex h-[30px] items-center rounded-md"
        >
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenNote(note.id)}
            className="h-full min-w-0 flex-1 justify-start gap-1.5 overflow-hidden rounded-md ps-1 pe-2"
          >
            {showIcon !== false && note.icon ? (
              <span
                className="flex size-[22px] shrink-0 items-center justify-center text-base leading-none"
                aria-hidden
              >
                {note.icon}
              </span>
            ) : (
              <span className="text-muted-foreground flex size-[22px] shrink-0 items-center justify-center">
                <FileTextIcon className="size-[18px]" />
              </span>
            )}
            <span className="text-foreground truncate text-sm">
              {note.title}
            </span>
          </Button>

          <div
            className={cn(
              "absolute end-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5",
              "opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100",
            )}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="text-muted-foreground size-7"
                  aria-label="More actions"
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
                <DropdownMenuItem onSelect={() => void duplicate(note)}>
                  Duplicate
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    router.push(`/a/notes/${note.id}#discussions`)
                  }
                >
                  <MessageSquareIcon className="size-4" />
                  Comment
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => void deleteNote.mutateAsync(note.id)}
                >
                  <Trash2Icon className="size-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      ))}

      <Button
        type="button"
        variant="ghost"
        className="text-muted-foreground h-[30px] justify-start gap-1.5 rounded-md px-1 text-sm"
        onClick={() => {
          const q = new URLSearchParams();
          q.set("picker", "1");
          if (folderId) q.set("folder", folderId);
          router.push(`/a/notes/new?${q.toString()}`);
        }}
      >
        <PlusIcon className="size-4 opacity-70" />
        New page
      </Button>

      {filteredNotes.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">
          No notes in this list yet.
        </p>
      ) : null}
    </div>
  );
}
