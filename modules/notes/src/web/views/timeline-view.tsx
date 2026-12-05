"use client";

import { useMemo } from "react";
import {
  addMonths,
  differenceInCalendarDays,
  eachMonthOfInterval,
  endOfMonth,
  format,
  isValid,
  parseISO,
  startOfMonth,
} from "date-fns";

import type { Note } from "../../validators/note";
import { formatNoteDay } from "./helpers";
import type { NotesViewContext } from "./types";

function barRange(note: Note): { start: Date; end: Date } | null {
  const startRaw = note.start_at ?? note.created_at;
  const endRaw = note.due_at ?? note.updated_at;
  const start = parseISO(startRaw);
  const end = parseISO(endRaw);
  if (!isValid(start) || !isValid(end)) return null;
  if (end < start) return { start: end, end: start };
  return { start, end };
}

export function TimelineView({ filteredNotes, onOpenNote }: NotesViewContext) {
  const { months, noDate, ranged, windowStart, totalDays } = useMemo(() => {
    const withRange: { note: Note; start: Date; end: Date }[] = [];
    const undated: Note[] = [];
    for (const note of filteredNotes) {
      const range = barRange(note);
      if (!range) {
        undated.push(note);
        continue;
      }
      withRange.push({ note, ...range });
    }
    const now = new Date();
    if (withRange.length === 0) {
      const m = startOfMonth(now);
      return {
        months: [m],
        noDate: undated,
        ranged: withRange,
        windowStart: m,
        totalDays: 30,
      };
    }
    const first = withRange[0];
    if (!first) {
      const m = startOfMonth(now);
      return {
        months: [m],
        noDate: undated,
        ranged: withRange,
        windowStart: m,
        totalDays: 30,
      };
    }
    const min = withRange.reduce(
      (a, r) => (r.start < a ? r.start : a),
      first.start,
    );
    const max = withRange.reduce(
      (a, r) => (r.end > a ? r.end : a),
      first.end,
    );
    const windowStart = startOfMonth(addMonths(min, -1));
    const windowEnd = endOfMonth(addMonths(max, 1));
    const months = eachMonthOfInterval({ start: windowStart, end: windowEnd });
    const totalDays = Math.max(
      1,
      differenceInCalendarDays(windowEnd, windowStart) + 1,
    );
    return {
      months,
      noDate: undated,
      ranged: withRange,
      windowStart,
      totalDays,
    };
  }, [filteredNotes]);

  return (
    <div className="flex flex-col gap-4 overflow-x-auto">
      <div className="flex min-w-[520px] gap-0 border-b pb-2 pl-[140px]">
        {months.map((m) => (
          <div
            key={m.toISOString()}
            className="text-muted-foreground min-w-[72px] flex-1 text-center text-xs font-medium"
          >
            {format(m, "MMM yyyy")}
          </div>
        ))}
      </div>
      <div className="flex min-w-[520px] flex-col gap-2">
        {ranged.map(({ note, start, end }) => {
          const offset = differenceInCalendarDays(start, windowStart);
          const span = Math.max(1, differenceInCalendarDays(end, start) + 1);
          const leftPct = (offset / totalDays) * 100;
          const widthPct = (span / totalDays) * 100;
          return (
            <div
              key={note.id}
              className="grid grid-cols-[140px_1fr] items-center gap-2"
            >
              <span className="truncate text-sm font-medium">{note.title}</span>
              <div className="bg-muted/40 relative h-8 rounded-md">
                <button
                  type="button"
                  onClick={() => onOpenNote(note.id)}
                  title={`${formatNoteDay(start.toISOString())} – ${formatNoteDay(end.toISOString())}`}
                  className="bg-primary/80 hover:bg-primary absolute top-1 h-6 min-w-[24px] rounded-md px-2"
                  style={{
                    left: `${Math.min(100, Math.max(0, leftPct))}%`,
                    width: `${Math.min(100 - leftPct, widthPct)}%`,
                  }}
                >
                  <span className="sr-only">{note.title}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-muted-foreground text-sm">No date ({noDate.length})</p>
    </div>
  );
}