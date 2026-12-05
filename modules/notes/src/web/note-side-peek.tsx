"use client";

import Link from "next/link";
import { ExpandIcon } from "lucide-react";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@acme/ui/sheet";

import { useNote, useUpdateNote } from "../hooks/use-notes";
import { NotesEditor } from "./notes-editor";

export interface NoteSidePeekProps {
  noteId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Side peek for views with `openIn: "side_peek"` — edit without leaving the library.
 */
export function NoteSidePeek({
  noteId,
  open,
  onOpenChange,
}: NoteSidePeekProps) {
  const noteQuery = useNote(noteId ?? undefined);
  const updateNote = useUpdateNote();
  const note = noteQuery.data;
  const locked = !!(note?.locked_by && note.locked_at);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-xl"
        aria-label="Note side peek"
      >
        <SheetHeader className="border-b px-4 py-3">
          <div className="flex items-start justify-between gap-2 pe-8">
            <SheetTitle className="truncate text-base font-semibold">
              {note?.icon ? <span className="me-1">{note.icon}</span> : null}
              {note?.title.trim()
                ? note.title.trim()
                : noteQuery.isLoading
                  ? "Loading…"
                  : "Untitled"}
            </SheetTitle>
            {note ? (
              <Button asChild type="button" size="sm" variant="outline">
                <Link href={`/a/notes/${note.id}`}>
                  <ExpandIcon className="size-3.5" />
                  Open
                </Link>
              </Button>
            ) : null}
          </div>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4 py-4">
          {!note && !noteQuery.isLoading ? (
            <p className="text-muted-foreground text-sm">Note not found.</p>
          ) : note ? (
            <>
              <Input
                value={note.title}
                readOnly={locked}
                onChange={(e) => {
                  const title = e.target.value || "Untitled";
                  void updateNote.mutateAsync({ id: note.id, title });
                }}
                className="placeholder:text-muted-foreground mb-4 h-auto border-0 bg-transparent px-0 text-2xl font-semibold tracking-tight shadow-none focus-visible:ring-0"
                placeholder="Untitled"
                aria-label="Note title"
              />
              <NotesEditor
                value={note.content}
                style="playground"
                readOnly={locked}
                hideToolbars={locked}
                showAiSettings={false}
                onChange={(content) => {
                  void updateNote.mutateAsync({ id: note.id, content });
                }}
              />
            </>
          ) : (
            <p className="text-muted-foreground text-sm">Loading note…</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
