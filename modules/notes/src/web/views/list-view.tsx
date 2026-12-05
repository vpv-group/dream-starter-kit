"use client";

import { useRouter } from "next/navigation";
import {
  CopyIcon,
  FileTextIcon,
  GripVerticalIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";

import { useCreateNote, useDeleteNote } from "../../hooks/use-notes";
import type { Note } from "../../validators/note";
import type { NotesViewContext } from "./types";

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
    <div className="flex flex-col gap-0.5 py-1">
      {filteredNotes.map((note) => (
        <LabelRow
          key={note.id}
          icon={showIcon ? (note.icon ?? null) : null}
          title={note.title}
          onClick={() => onOpenNote(note.id)}
          menu={
            <RowMenu
              onCopy={() => {
                void navigator.clipboard.writeText(
                  `${window.location.origin}/a/notes/${note.id}`,
                );
                toast.success("Link copied");
              }}
              onDuplicate={() => void duplicate(note)}
              onDelete={() => void deleteNote.mutateAsync(note.id)}
              onComment={() =>
                router.push(`/a/notes/${note.id}#discussions`)
              }
            />
          }
        />
      ))}
      <button
        type="button"
        className="text-muted-foreground hover:bg-muted/60 hover:text-foreground group flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors"
        onClick={() => {
          const q = new URLSearchParams();
          q.set("picker", "1");
          if (folderId) q.set("folder", folderId);
          router.push(`/a/notes/new?${q.toString()}`);
        }}
      >
        <PlusIcon className="size-4 opacity-60" />
        <span>New page</span>
      </button>
    </div>
  );
}

function LabelRow({
  icon,
  title,
  onClick,
  menu,
}: {
  icon: string | null;
  title: string;
  onClick: () => void;
  menu: React.ReactNode;
}) {
  return (
    <div className="group hover:bg-muted/60 flex items-center gap-1 rounded-md px-1 py-0.5">
      <span className="text-muted-foreground flex w-6 shrink-0 justify-center opacity-0 transition-opacity group-hover:opacity-100">
        <GripVerticalIcon className="size-4" />
      </span>
      <button
        type="button"
        onClick={onClick}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1.5 text-left text-sm"
      >
        {icon ? (
          <span className="text-base leading-none">{icon}</span>
        ) : (
          <FileTextIcon className="text-muted-foreground size-4 shrink-0" />
        )}
        <span className="truncate font-medium">{title}</span>
      </button>
      <div className="opacity-0 transition-opacity group-hover:opacity-100">
        {menu}
      </div>
    </div>
  );
}

function RowMenu({
  onCopy,
  onDuplicate,
  onDelete,
  onComment,
}: {
  onCopy: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onComment: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="icon" variant="ghost" className="size-8">
          <MoreHorizontalIcon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onCopy}>
          <CopyIcon className="size-4" />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDuplicate}>Duplicate</DropdownMenuItem>
        <DropdownMenuItem onSelect={onComment}>
          <MessageSquareIcon className="size-4" />
          Comment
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
  );
}