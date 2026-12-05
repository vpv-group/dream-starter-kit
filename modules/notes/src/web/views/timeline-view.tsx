"use client";

import { useMemo, useState } from "react";
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  isSameDay,
  isSaturday,
  isSunday,
  isValid,
  parseISO,
  startOfDay,
  startOfMonth,
} from "date-fns";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { ScrollArea, ScrollBar } from "@acme/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";

import type { Note } from "../../validators/note";
import type { NotesViewContext } from "./types";
import { useCreateNote } from "../../hooks/use-notes";

type ZoomLevel =
  "day" | "week" | "bi_week" | "month" | "quarter" | "year" | "5_years";

const ZOOM_DAYS: Record<ZoomLevel, number> = {
  day: 14,
  week: 28,
  bi_week: 42,
  month: 90,
  quarter: 180,
  year: 365,
  "5_years": 365 * 3,
};

/** Pixel width of one day column — Month ≈ 40px from the export. */
const DAY_WIDTH: Record<ZoomLevel, number> = {
  day: 96,
  week: 64,
  bi_week: 48,
  month: 40,
  quarter: 20,
  year: 8,
  "5_years": 3,
};

function noteDate(note: Note, prefer: "due_at" | "start_at" | "created_at") {
  const raw =
    prefer === "due_at"
      ? (note.due_at ?? note.start_at ?? note.created_at)
      : prefer === "start_at"
        ? (note.start_at ?? note.due_at ?? note.created_at)
        : note.created_at;
  if (!raw) return null;
  const d = parseISO(raw);
  return isValid(d) ? startOfDay(d) : null;
}

/**
 * Notion-style Timeline view (UX from the saved Timeline View export).
 * Fixed day columns · month labels · weekend bands · card bars with title
 * spilling right · No date (N) · Month/Today · New row.
 * Uses shadcn Button / Select / ScrollArea and theme tokens for light/dark.
 */
export function TimelineView({
  filteredNotes,
  workspaceId,
  folderId,
  onOpenNote,
  config,
  showIcon,
}: NotesViewContext) {
  const prefer = config.showTimelineBy ?? "due_at";
  const [zoom, setZoom] = useState<ZoomLevel>("month");
  const [anchor, setAnchor] = useState(() => startOfMonth(new Date()));
  const createNote = useCreateNote();

  const dayW = DAY_WIDTH[zoom];
  const span = ZOOM_DAYS[zoom];

  const { days, bars, noDateCount, todayLeftPx, monthLabels } = useMemo(() => {
    const windowStart = startOfDay(anchor);
    const windowEnd = addDays(windowStart, span - 1);
    const days = eachDayOfInterval({ start: windowStart, end: windowEnd });

    const bars: {
      note: Note;
      leftPx: number;
      widthPx: number;
    }[] = [];
    let undated = 0;

    for (const note of filteredNotes) {
      const start = noteDate(note, prefer);
      if (!start) {
        undated++;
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
      const clampedStart = rangeStart < windowStart ? windowStart : rangeStart;
      const clampedEnd = rangeEnd > windowEnd ? windowEnd : rangeEnd;
      const left = differenceInCalendarDays(clampedStart, windowStart);
      const width = Math.max(
        1,
        differenceInCalendarDays(clampedEnd, clampedStart) + 1,
      );
      bars.push({
        note,
        leftPx: left * dayW,
        widthPx: Math.max(dayW * 0.9, width * dayW - 4),
      });
    }

    const today = startOfDay(new Date());
    let todayLeftPx: number | null = null;
    if (today >= windowStart && today <= windowEnd) {
      todayLeftPx =
        differenceInCalendarDays(today, windowStart) * dayW + dayW / 2;
    }

    const monthLabels: { key: string; label: string; leftPx: number }[] = [];
    let i = 0;
    while (i < days.length) {
      const day = days[i];
      if (!day) break;
      const monthKey = format(day, "yyyy-MM");
      let j = i + 1;
      while (j < days.length) {
        const next = days[j];
        if (!next || format(next, "yyyy-MM") !== monthKey) break;
        j++;
      }
      monthLabels.push({
        key: monthKey,
        label:
          monthLabels.length === 0
            ? format(day, "MMMM yyyy")
            : format(day, "MMMM"),
        leftPx: i * dayW,
      });
      i = j;
    }

    return {
      days,
      bars,
      noDateCount: undated,
      todayLeftPx,
      monthLabels,
    };
  }, [anchor, dayW, filteredNotes, prefer, span]);

  const canvasWidth = days.length * dayW;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground h-8 px-2"
          title="Notes without a date property"
        >
          {noDateCount > 0 ? `No date (${noDateCount})` : "\u00a0"}
        </Button>
        <div className="flex items-center gap-1">
          <Select value={zoom} onValueChange={(v) => setZoom(v as ZoomLevel)}>
            <SelectTrigger className="text-muted-foreground h-8 w-[110px] border-0 shadow-none">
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
            size="sm"
            variant="ghost"
            className="text-muted-foreground h-8"
            onClick={() => setAnchor(startOfMonth(new Date()))}
          >
            Today
          </Button>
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

      <ScrollArea className="bg-background w-full rounded-md border">
        <div style={{ width: canvasWidth, minWidth: "100%" }}>
          <div
            className="border-border relative h-9 border-b"
            style={{ width: canvasWidth }}
          >
            {monthLabels.map((m) => (
              <div
                key={m.key}
                className="text-foreground absolute top-0 flex h-8 items-end pb-1 text-sm font-medium"
                style={{ left: m.leftPx }}
              >
                {m.label}
              </div>
            ))}
          </div>

          <div
            className="border-border relative h-7 border-b"
            style={{ width: canvasWidth }}
          >
            {days.map((d, i) => {
              const isToday = isSameDay(d, new Date());
              return (
                <div
                  key={d.toISOString()}
                  className="absolute top-0 flex h-7 items-start justify-center"
                  style={{ left: i * dayW, width: dayW }}
                >
                  <span
                    className={cn(
                      "text-muted-foreground flex size-6 items-center justify-center rounded-full text-[12px]",
                      isToday &&
                        "bg-destructive text-destructive-foreground font-semibold",
                    )}
                  >
                    {format(d, "d")}
                  </span>
                </div>
              );
            })}
          </div>

          <div
            className="relative min-h-[200px] pb-24"
            style={{ width: canvasWidth }}
          >
            {days.map((d, i) =>
              isSaturday(d) || isSunday(d) ? (
                <div
                  key={`wk-${d.toISOString()}`}
                  aria-hidden
                  className="bg-muted/40 pointer-events-none absolute top-0 bottom-0"
                  style={{ left: i * dayW, width: dayW }}
                />
              ) : null,
            )}

            {todayLeftPx != null ? (
              <div
                aria-hidden
                className="bg-destructive/70 pointer-events-none absolute top-0 bottom-0 z-[1] w-px"
                style={{ left: todayLeftPx }}
              />
            ) : null}

            {bars.length === 0 ? (
              <div className="text-muted-foreground flex h-40 items-center justify-center text-sm">
                No dated notes in this range. Set a Due date on a note to plot
                it here.
              </div>
            ) : (
              <ul className="relative z-[2] flex flex-col py-1">
                {bars.map(({ note, leftPx, widthPx }) => (
                  <li
                    key={note.id}
                    className="relative h-9"
                    style={{ width: canvasWidth }}
                  >
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => onOpenNote(note.id)}
                      data-testid="timeline-item-bar"
                      className="bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground border-border absolute top-0.5 flex h-[34px] items-center gap-1.5 overflow-visible rounded-md px-1.5 text-left text-sm font-medium shadow-sm"
                      style={{
                        left: leftPx,
                        width: widthPx,
                        minWidth: 36,
                      }}
                      title={note.title}
                    >
                      {showIcon !== false && note.icon ? (
                        <span className="shrink-0 text-sm leading-none">
                          {note.icon}
                        </span>
                      ) : null}
                      <span
                        className="pointer-events-none absolute top-0 left-0 flex h-full items-center truncate ps-1.5 text-sm font-medium"
                        style={{
                          width: Math.max(widthPx, 200),
                          maxWidth: 400,
                        }}
                      >
                        {note.title}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="sticky left-0 z-[3] mt-1 flex h-9 items-center ps-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground h-8"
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
            </div>
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  );
}
