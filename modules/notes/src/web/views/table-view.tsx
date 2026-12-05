"use client";

import {
  CalendarIcon,
  CircleDotIcon,
  ClockIcon,
  EyeIcon,
  FileTextIcon,
  FlagIcon,
  PlusIcon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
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

import type { NotePriority, NoteStatus } from "../../validators/note";
import type { NotesViewContext } from "./types";
import { useCreateNote, useUpdateNote } from "../../hooks/use-notes";
import {
  formatNoteDate,
  noteEffectivePriority,
  noteEffectiveStatus,
  PRIORITY_OPTIONS,
  priorityBadgeVariant,
  priorityLabel,
  STATUS_OPTIONS,
  statusBadgeVariant,
  statusLabel,
} from "./helpers";

/**
 * Notion-style Table view (UX from the saved Table View export).
 * Frozen Name column · property cells · Empty placeholders · New row.
 * Built with shadcn Table / Badge / Select so light and dark themes apply.
 */
export function TableView({
  filteredNotes,
  workspaceId,
  folderId,
  onOpenNote,
  showIcon,
}: NotesViewContext) {
  const updateNote = useUpdateNote();
  const createNote = useCreateNote();

  return (
    <div className="pb-2">
      <Table className="min-w-[1100px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead
              className={cn(
                "bg-background sticky left-0 z-[1] w-[280px] min-w-[280px]",
              )}
            >
              <HeadLabel icon={<FileTextIcon className="size-3.5" />}>
                Name
              </HeadLabel>
            </TableHead>
            <TableHead className="w-[200px] min-w-[160px]">
              <HeadLabel icon={<CircleDotIcon className="size-3.5" />}>
                Status
              </HeadLabel>
            </TableHead>
            <TableHead className="w-[200px] min-w-[160px]">
              <HeadLabel icon={<FlagIcon className="size-3.5" />}>
                Priority
              </HeadLabel>
            </TableHead>
            <TableHead className="w-[200px] min-w-[160px]">
              <HeadLabel icon={<CalendarIcon className="size-3.5" />}>
                Date
              </HeadLabel>
            </TableHead>
            <TableHead className="w-[200px] min-w-[160px]">
              <HeadLabel icon={<ClockIcon className="size-3.5" />}>
                Created
              </HeadLabel>
            </TableHead>
            <TableHead className="w-[200px] min-w-[160px]">
              <HeadLabel icon={<ClockIcon className="size-3.5" />}>
                Updated
              </HeadLabel>
            </TableHead>
            <TableHead className="w-[200px] min-w-[160px]">
              <HeadLabel icon={<EyeIcon className="size-3.5" />}>
                Visibility
              </HeadLabel>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredNotes.map((note) => {
            const status = noteEffectiveStatus(note);
            const priority = noteEffectivePriority(note);
            return (
              <TableRow key={note.id}>
                <TableCell
                  className={cn(
                    "bg-background sticky left-0 z-[1] font-medium",
                  )}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onOpenNote(note.id)}
                    className="h-auto w-full min-w-0 justify-start gap-2 px-0 font-normal"
                  >
                    {showIcon !== false && note.icon ? (
                      <span className="shrink-0 text-base leading-none">
                        {note.icon}
                      </span>
                    ) : (
                      <FileTextIcon className="text-muted-foreground size-4 shrink-0" />
                    )}
                    <span className="text-foreground truncate">
                      {note.title}
                    </span>
                  </Button>
                </TableCell>
                <TableCell>
                  <Select
                    value={status}
                    onValueChange={(v) => {
                      void updateNote.mutateAsync({
                        id: note.id,
                        status: v as NoteStatus,
                      });
                    }}
                  >
                    <SelectTrigger className="h-8 w-full justify-start border-0 bg-transparent px-0 shadow-none">
                      {status === "no_status" ? (
                        <Empty />
                      ) : (
                        <Badge variant={statusBadgeVariant(status)}>
                          {statusLabel(status)}
                        </Badge>
                      )}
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
                  <Select
                    value={priority}
                    onValueChange={(v) => {
                      void updateNote.mutateAsync({
                        id: note.id,
                        priority: v as NotePriority,
                      });
                    }}
                  >
                    <SelectTrigger className="h-8 w-full justify-start border-0 bg-transparent px-0 shadow-none">
                      {priority === "none" ? (
                        <Empty />
                      ) : (
                        <Badge variant={priorityBadgeVariant(priority)}>
                          {priorityLabel(priority)}
                        </Badge>
                      )}
                    </SelectTrigger>
                    <SelectContent>
                      {PRIORITY_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  {note.due_at ? (
                    <span className="text-foreground text-sm">
                      {formatNoteDate(note.due_at)}
                    </span>
                  ) : (
                    <Empty />
                  )}
                </TableCell>
                <TableCell>
                  <span className="text-muted-foreground text-sm">
                    {formatNoteDate(note.created_at)}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="text-muted-foreground text-sm">
                    {formatNoteDate(note.updated_at)}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="text-muted-foreground text-sm capitalize">
                    {note.visibility}
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Button
        type="button"
        variant="ghost"
        className="text-muted-foreground mt-1 h-9 justify-start px-3"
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
        <PlusIcon className="size-4" />
        New
      </Button>

      {filteredNotes.length === 0 ? (
        <p className="text-muted-foreground px-3 py-8 text-center text-sm">
          No notes match this view.
        </p>
      ) : null}
    </div>
  );
}

function HeadLabel({
  children,
  icon,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
}) {
  return (
    <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
      <span className="opacity-60">{icon}</span>
      {children}
    </span>
  );
}

function Empty() {
  return <span className="text-muted-foreground/50 text-sm">Empty</span>;
}
