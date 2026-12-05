"use client";

import { Badge } from "@acme/ui/badge";
import { Board, BoardCard } from "@acme/ui/board";

import { useUpdateNote } from "../../hooks/use-notes";
import type { Note, NoteStatus } from "../../validators/note";
import {
  BOARD_STATUS_ORDER,
  noteEffectivePriority,
  noteEffectiveStatus,
  priorityBadgeClass,
  priorityLabel,
  statusLabel,
} from "./helpers";
import type { NotesViewContext } from "./types";

export function BoardView({ filteredNotes, onOpenNote }: NotesViewContext) {
  const updateNote = useUpdateNote();

  const columns = BOARD_STATUS_ORDER.map((status) => ({
    id: status,
    title: statusLabel(status),
    items: filteredNotes.filter((n) => noteEffectiveStatus(n) === status),
  }));

  return (
    <Board<Note>
      className="min-h-[420px]"
      columns={columns}
      getItemId={(n) => n.id}
      getItemLabel={(n) => n.title}
      onOpenItem={(n) => onOpenNote(n.id)}
      onMove={(move) => {
        void updateNote.mutateAsync({
          id: move.itemId,
          status: move.toColumn as NoteStatus,
        });
      }}
      renderCard={(note, state) => (
        <BoardCard
          isOverlay={state.isOverlay}
          className="cursor-pointer"
          onClick={() => onOpenNote(note.id)}
        >
          <span className="font-medium leading-snug">{note.title}</span>
          {noteEffectivePriority(note) !== "none" ? (
            <Badge
              variant="secondary"
              className={`w-fit text-xs ${priorityBadgeClass(noteEffectivePriority(note))}`}
            >
              {priorityLabel(noteEffectivePriority(note))}
            </Badge>
          ) : null}
        </BoardCard>
      )}
    />
  );
}