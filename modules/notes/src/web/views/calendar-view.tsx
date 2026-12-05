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
  isValid,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";

import type { Note } from "../../validators/note";
import type { NotesViewContext } from "./types";
import { useCreateNote } from "../../hooks/use-notes";

/**
 * Notion-style Calendar view (UX from the saved Calendar HTML export).
 * Month grid · Sun–Sat header · day number top-right · "Mon D" on the 1st ·
 * event pills · No date (N) · hover "+" to create on that day.
 * Original implementation — no third-party CSS/JS copied.
 */
export function CalendarView({
  filteredNotes,
  workspaceId,
  folderId,
  onOpenNote,
  config,
}: NotesViewContext) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const createNote = useCreateNote();
  const dateProp = config.showTimelineBy ?? "due_at";

  const { byDay, noDateCount, weeks } = useMemo(() => {
    const start = startOfWeek(startOfMonth(month));
    const end = endOfWeek(endOfMonth(month));
    const allDays = eachDayOfInterval({ start, end });

    const map = new Map<string, Note[]>();
    let noDate = 0;
    for (const note of filteredNotes) {
      const raw =
        dateProp === "created_at"
          ? note.created_at
          : dateProp === "start_at"
            ? (note.start_at ?? note.due_at)
            : (note.due_at ?? note.start_at);
      if (!raw) {
        noDate++;
        continue;
      }
      const d = parseISO(raw);
      if (!isValid(d)) {
        noDate++;
        continue;
      }
      const key = format(startOfDay(d), "yyyy-MM-dd");
      const list = map.get(key) ?? [];
      list.push(note);
      map.set(key, list);
    }

    const weeks: Date[][] = [];
    for (let i = 0; i < allDays.length; i += 7) {
      weeks.push(allDays.slice(i, i + 7));
    }

    return { byDay: map, noDateCount: noDate, weeks };
  }, [dateProp, filteredNotes, month]);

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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:bg-muted hover:text-foreground h-auto font-normal"
          title="Notes without a date for this calendar"
        >
          No date ({noDateCount})
        </Button>
        <div className="flex items-center gap-1">
          <h2 className="mr-2 text-sm font-medium tabular-nums">
            {format(month, "MMMM yyyy")}
          </h2>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Previous Month"
            onClick={() => setMonth((m) => subMonths(m, 1))}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setMonth(startOfMonth(new Date()))}
          >
            Today
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Next Month"
            onClick={() => setMonth((m) => addMonths(m, 1))}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </div>

      <div className="bg-border overflow-hidden rounded-md border">
        <div className="bg-background text-muted-foreground grid grid-cols-7 border-b text-center text-xs">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="h-6 leading-6">
              {d}
            </div>
          ))}
        </div>

        <div className="bg-background flex flex-col">
          {weeks.map((week) => (
            <div
              key={week[0]?.toISOString() ?? "w"}
              className="grid min-h-[124px] grid-cols-7"
            >
              {week.map((day) => {
                const key = format(day, "yyyy-MM-dd");
                const items = byDay.get(key) ?? [];
                const inMonth = isSameMonth(day, month);
                const today = isSameDay(day, new Date());
                const isMonthStart = format(day, "d") === "1";
                const dayLabel = isMonthStart
                  ? format(day, "MMM d")
                  : format(day, "d");

                return (
                  <div
                    key={key}
                    className={cn(
                      "group relative border-r border-b last:border-r-0",
                      !inMonth && "bg-muted/30",
                    )}
                  >
                    <div
                      className={cn(
                        "absolute top-1 right-2.5 text-sm leading-6 tabular-nums",
                        !inMonth && "text-muted-foreground",
                        today &&
                          "bg-destructive text-destructive-foreground rounded-full px-1.5 font-semibold",
                      )}
                    >
                      {dayLabel}
                    </div>

                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`New note on ${format(day, "MMM d")}`}
                      className="text-muted-foreground hover:bg-muted absolute top-1 left-1 size-6 rounded opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={() => onCreateOnDay(day)}
                    >
                      <PlusIcon className="size-3.5" />
                    </Button>

                    <ul className="absolute inset-x-1 top-[30px] bottom-1 space-y-0.5 overflow-hidden">
                      {items.slice(0, 3).map((note) => (
                        <li key={note.id}>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenNote(note.id)}
                            className={cn(
                              "bg-muted/80 hover:bg-muted h-auto w-full max-w-full justify-start truncate rounded-md px-1.5 py-1 text-[11px] font-medium shadow-sm",
                              "border-border/40 border",
                            )}
                            title={note.title}
                          >
                            {config.showPageIcon !== false && note.icon
                              ? `${note.icon} `
                              : null}
                            {note.title}
                          </Button>
                        </li>
                      ))}
                      {items.length > 3 ? (
                        <li className="text-muted-foreground px-1 text-[10px]">
                          +{items.length - 3} more
                        </li>
                      ) : null}
                    </ul>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
