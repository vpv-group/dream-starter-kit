"use client";

import { FileTextIcon } from "lucide-react";

import { Badge } from "@acme/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@acme/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";

import { useUpdateNote } from "../../hooks/use-notes";
import type { NoteStatus } from "../../validators/note";
import {
  formatNoteDate,
  noteEffectiveStatus,
  priorityBadgeClass,
  priorityLabel,
  STATUS_OPTIONS,
  statusBadgeClass,
  statusLabel,
} from "./helpers";
import type { NotesViewContext } from "./types";

export function TableView({ filteredNotes, onOpenNote }: NotesViewContext) {
  const updateNote = useUpdateNote();

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead className="w-36">Status</TableHead>
            <TableHead className="w-28">Priority</TableHead>
            <TableHead className="w-32">Due</TableHead>
            <TableHead className="w-28">Visibility</TableHead>
            <TableHead className="w-40">Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredNotes.map((note) => (
            <TableRow key={note.id} className="hover:bg-muted/40">
              <TableCell>
                <button
                  type="button"
                  onClick={() => onOpenNote(note.id)}
                  className="flex max-w-md items-center gap-2 text-left font-medium"
                >
                  {note.icon ? (
                    <span>{note.icon}</span>
                  ) : (
                    <FileTextIcon className="text-muted-foreground size-4" />
                  )}
                  <span className="truncate">{note.title}</span>
                </button>
              </TableCell>
              <TableCell>
                <Select
                  value={noteEffectiveStatus(note)}
                  onValueChange={(v) => {
                    void updateNote.mutateAsync({
                      id: note.id,
                      status: v as NoteStatus,
                    });
                  }}
                >
                  <SelectTrigger className="h-8 border-0 bg-transparent shadow-none">
                    <Badge
                      variant="secondary"
                      className={statusBadgeClass(noteEffectiveStatus(note))}
                    >
                      {statusLabel(noteEffectiveStatus(note))}
                    </Badge>
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell>
                <Badge
                  variant="secondary"
                  className={priorityBadgeClass(note.priority)}
                >
                  {priorityLabel(note.priority)}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {formatNoteDate(note.due_at)}
              </TableCell>
              <TableCell className="text-muted-foreground capitalize">
                {note.visibility}
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {formatNoteDate(note.updated_at)}
              </TableCell>
            </TableRow>
          ))}
          {filteredNotes.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={6}
                className="text-muted-foreground py-10 text-center"
              >
                No notes match this view.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  );
}