"use client";

import { useMemo, useState } from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";

import { Button } from "@acme/ui/button";
import { cn } from "@acme/ui";

import { useCreateNote } from "../../hooks/use-notes";
import type { Note } from "../../validators/note";
import type { NotesViewContext } from "./types";

function noteDay(note: Note): Date {
  const raw = note.due_at ?? note.created_at;
  return parseISO(raw);
}

export function CalendarView({
  filteredNotes,
  workspaceId,
  folderId,
  onOpenNote,
}: NotesViewContext) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const createNote = useCreateNote();

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month));
    const end = endOfWeek(endOfMonth(month));
    return eachDayOfInterval({ start, end });
  }, [month]);

  const byDay = useMemo(() => {
    const map = new Map<string, Note[]>();
    for (const note of filteredNotes) {
      const d = noteDay(note);
      const key = format(d, "yyyy-MM-dd");
      const list = map.get(key) ?? [];
      list.push(note);
      map.set(key, list);
    }
    return map;
  }, [filteredNotes]);

  const onCreateOnDay = (day: Date) => {
    const dueAt = new Date(day);
    dueAt.setHours(12, 0, 0, 0);
    void createNote
      .mutateAsync({
        workspaceId,
        folderId,
        title: "Untitled",
        dueAt: dueAt.toISOString(),
      })
      .then((row) => onOpenNote(row.id));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{format(month, "MMMM yyyy")}</h2>
        <div className="flex gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => setMonth((m) => subMonths(m, 1))}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => setMonth((m) => addMonths(m, 1))}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-px rounded-lg border bg-border text-center text-xs font-medium">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="bg-muted/40 text-muted-foreground py-2">
            {d}
          </div>
        ))}
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          const items = byDay.get(key) ?? [];
          const inMonth = isSameMonth(day, month);
          return (
            <div
              key={key}
              className={cn(
                "bg-background group min-h-24 p-1 text-left",
                !inMonth && "bg-muted/20 text-muted-foreground",
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={cn(
                    "tabular-nums",
                    isSameDay(day, new Date()) &&
                      "bg-primary text-primary-foreground inline-flex size-6 items-center justify-center rounded-full text-xs",
                  )}
                >
                  {format(day, "d")}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-6 opacity-0 group-hover:opacity-100"
                  onClick={() => onCreateOnDay(day)}
                >
                  <PlusIcon className="size-3.5" />
                </Button>
              </div>
              <ul className="mt-1 space-y-0.5">
                {items.slice(0, 3).map((note) => (
                  <li key={note.id}>
                    <button
                      type="button"
                      onClick={() => onOpenNote(note.id)}
                      className="bg-muted hover:bg-muted/80 w-full truncate rounded px-1 py-0.5 text-left text-[11px]"
                    >
                      {note.icon ? `${note.icon} ` : null}
                      {note.title}
                    </button>
                  </li>
                ))}
                {items.length > 3 ? (
                  <li className="text-muted-foreground text-[10px]">
                    +{items.length - 3} more
                  </li>
                ) : null}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}