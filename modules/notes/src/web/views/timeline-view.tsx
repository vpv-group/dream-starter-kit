"use client";

import { useMemo, useState } from "react";
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  isSameDay,
  isSaturday,
  isSunday,
  isValid,
  parseISO,
  startOfDay,
  startOfMonth,
} from "date-fns";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { cn } from "@acme/ui";

import type { Note } from "../../validators/note";
import type { NotesViewContext } from "./types";

type ZoomLevel =
  | "day"
  | "week"
  | "bi_week"
  | "month"
  | "quarter"
  | "year"
  | "5_years";

const ZOOM_DAYS: Record<ZoomLevel, number> = {
  day: 1,
  week: 7,
  bi_week: 14,
  month: 42,
  quarter: 90,
  year: 365,
  "5_years": 365 * 5,
};

function noteDate(note: Note, prefer: "due_at" | "start_at" | "created_at") {
  const raw =
    prefer === "due_at"
      ? note.due_at ?? note.start_at ?? note.created_at
      : prefer === "start_at"
        ? note.start_at ?? note.due_at ?? note.created_at
        : note.created_at;
  if (!raw) return null;
  const d = parseISO(raw);
  return isValid(d) ? startOfDay(d) : null;
}

/**
 * Timeline view — Notion-like month strip with today marker, scale control,
 * and bars for dated notes. Empty when no dates (matches the reference DB).
 */
export function TimelineView({
  filteredNotes,
  onOpenNote,
  config,
}: NotesViewContext) {
  const prefer = config.showTimelineBy ?? "due_at";
  const [zoom, setZoom] = useState<ZoomLevel>("month");
  const [anchor, setAnchor] = useState(() => startOfMonth(new Date()));

  const { days, bars, noDate, todayLeft } = useMemo(() => {
    const span = ZOOM_DAYS[zoom];
    const windowStart = startOfDay(anchor);
    const windowEnd = addDays(windowStart, span - 1);
    const days = eachDayOfInterval({ start: windowStart, end: windowEnd });

    const undated: Note[] = [];
    const bars: {
      note: Note;
      leftPct: number;
      widthPct: number;
    }[] = [];

    for (const note of filteredNotes) {
      const start = noteDate(note, prefer);
      if (!start) {
        undated.push(note);
        continue;
      }
      const endRaw = note.due_at
        ? parseISO(note.due_at)
        : note.start_at
          ? parseISO(note.start_at)
          : start;
      const end = isValid(endRaw) ? startOfDay(endRaw) : start;
      const rangeStart = start < end ? start : end;
      const rangeEnd = start < end ? end : start;
      if (rangeEnd < windowStart || rangeStart > windowEnd) continue;
      const clampedStart =
        rangeStart < windowStart ? windowStart : rangeStart;
      const clampedEnd = rangeEnd > windowEnd ? windowEnd : rangeEnd;
      const left = differenceInCalendarDays(clampedStart, windowStart);
      const width =
        Math.max(1, differenceInCalendarDays(clampedEnd, clampedStart) + 1);
      bars.push({
        note,
        leftPct: (left / span) * 100,
        widthPct: (width / span) * 100,
      });
    }

    const today = startOfDay(new Date());
    let todayLeft: number | null = null;
    if (today >= windowStart && today <= windowEnd) {
      todayLeft =
        ((differenceInCalendarDays(today, windowStart) + 0.5) / span) * 100;
    }

    return { days, bars, noDate: undated, todayLeft };
  }, [anchor, filteredNotes, prefer, zoom]);

  const monthLabels = useMemo(() => {
    const labels: { key: string; label: string; span: number }[] = [];
    let i = 0;
    while (i < days.length) {
      const day = days[i]!;
      const month = format(day, "MMMM yyyy");
      let span = 1;
      while (
        i + span < days.length &&
        format(days[i + span]!, "MMMM yyyy") === month
      ) {
        span++;
      }
      labels.push({
        key: month,
        label:
          labels.length === 0
            ? format(day, "MMMM yyyy")
            : format(day, "MMMM"),
        span,
      });
      i += span;
    }
    return labels;
  }, [days]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {noDate.length > 0 ? `No date (${noDate.length})` : null}
        </p>
        <div className="flex items-center gap-1">
          <Select
            value={zoom}
            onValueChange={(v) => setZoom(v as ZoomLevel)}
          >
            <SelectTrigger className="h-8 w-[110px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="day">Day</SelectItem>
              <SelectItem value="week">Week</SelectItem>
              <SelectItem value="bi_week">Bi-week</SelectItem>
              <SelectItem value="month">Month</SelectItem>
              <SelectItem value="quarter">Quarter</SelectItem>
              <SelectItem value="year">Year</SelectItem>
              <SelectItem value="5_years">5 Years</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            onClick={() => setAnchor((a) => addMonths(a, -1))}
            aria-label="Previous"
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setAnchor(startOfMonth(new Date()))}
          >
            Today
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            onClick={() => setAnchor((a) => addMonths(a, 1))}
            aria-label="Next"
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </div>

      <div className="relative min-w-0 overflow-x-auto rounded-md border">
        <div className="min-w-[720px]">
          <div className="border-border/60 flex border-b">
            {monthLabels.map((m) => (
              <div
                key={m.key}
                className="text-muted-foreground border-border/40 border-r px-2 py-1.5 text-xs font-medium"
                style={{ flex: m.span }}
              >
                {m.label}
              </div>
            ))}
          </div>
          <div className="border-border/60 relative flex border-b">
            {days.map((d) => (
              <div
                key={d.toISOString()}
                className={cn(
                  "text-muted-foreground flex flex-1 flex-col items-center border-r py-1 text-[11px]",
                  (isSaturday(d) || isSunday(d)) && "bg-muted/40",
                  isSameDay(d, new Date()) &&
                    "text-destructive font-semibold",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full",
                    isSameDay(d, new Date()) &&
                      "bg-destructive text-destructive-foreground",
                  )}
                >
                  {format(d, "d")}
                </span>
              </div>
            ))}
            {todayLeft != null ? (
              <div
                aria-hidden
                className="bg-destructive/80 pointer-events-none absolute top-0 bottom-0 w-px"
                style={{ left: `${todayLeft}%` }}
              />
            ) : null}
          </div>

          <div className="relative min-h-[160px]">
            <div className="pointer-events-none absolute inset-0 flex">
              {days.map((d) => (
                <div
                  key={`bg-${d.toISOString()}`}
                  className={cn(
                    "flex-1 border-r border-transparent",
                    (isSaturday(d) || isSunday(d)) && "bg-muted/30",
                  )}
                />
              ))}
            </div>
            {todayLeft != null ? (
              <div
                aria-hidden
                className="bg-destructive/70 pointer-events-none absolute top-0 bottom-0 z-[1] w-px"
                style={{ left: `${todayLeft}%` }}
              />
            ) : null}

            {bars.length === 0 ? (
              <div className="text-muted-foreground flex h-40 items-center justify-center text-sm">
                No dated notes in this range. Set a Due date on a note to plot
                it here.
              </div>
            ) : (
              <ul className="relative z-[2] flex flex-col gap-1.5 p-2">
                {bars.map(({ note, leftPct, widthPct }) => (
                  <li key={note.id} className="relative h-8">
                    <button
                      type="button"
                      onClick={() => onOpenNote(note.id)}
                      className="bg-primary/85 text-primary-foreground hover:bg-primary absolute top-0 truncate rounded-md px-2 py-1.5 text-left text-xs font-medium shadow-sm"
                      style={{
                        left: `${leftPct}%`,
                        width: `max(48px, ${widthPct}%)`,
                      }}
                      title={note.title}
                    >
                      {note.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
