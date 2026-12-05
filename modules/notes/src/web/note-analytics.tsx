"use client";

import { useMemo, useState } from "react";
import {
  eachDayOfInterval,
  format,
  formatDistanceToNow,
  isValid,
  parseISO,
  startOfDay,
  subDays,
} from "date-fns";
import { CalendarIcon, ChevronDownIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";

import type { NoteActivityRow, NoteReadRow } from "../hooks/use-note-analytics";
import type { ProfileLite } from "./discussion-board";
import { discussionInitials } from "./discussion-board";

type RangeKey = "7" | "28" | "90";

const RANGE_LABEL: Record<RangeKey, string> = {
  "7": "Last 7 Days",
  "28": "Last 28 Days",
  "90": "Last 90 Days",
};

function relativeWhen(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    const d = parseISO(iso);
    if (!isValid(d)) return iso;
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return iso;
  }
}

export interface NoteAnalyticsProps {
  createdAt?: string | null;
  updatedAt?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  activity: NoteActivityRow[];
  reads: NoteReadRow[];
  profiles?: Record<string, ProfileLite>;
  currentUserId?: string | null;
  className?: string;
}

/**
 * Analytics tab — Notion-style Views chart, Viewers list, Editors.
 */
export function NoteAnalytics({
  createdAt,
  updatedAt,
  createdBy,
  updatedBy,
  activity,
  reads,
  profiles = {},
  currentUserId: _currentUserId,
  className,
}: NoteAnalyticsProps) {
  const [range, setRange] = useState<RangeKey>("28");
  const [shareHistory, setShareHistory] = useState(false);

  const days = Number(range);
  const since = useMemo(
    () => startOfDay(subDays(new Date(), days - 1)),
    [days],
  );

  const totalViews = useMemo(
    () => reads.reduce((sum, r) => sum + (r.view_count || 0), 0),
    [reads],
  );

  const dailyViews = useMemo(() => {
    const buckets = new Map<string, number>();
    const daysList = eachDayOfInterval({ start: since, end: new Date() });
    for (const d of daysList) {
      buckets.set(format(d, "yyyy-MM-dd"), 0);
    }
    for (const row of activity) {
      if (row.kind !== "viewed") continue;
      const d = parseISO(row.created_at);
      if (!isValid(d) || d < since) continue;
      const key = format(d, "yyyy-MM-dd");
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }
    // Fallback: if no viewed activity rows, put latest reads into their day.
    if ([...buckets.values()].every((v) => v === 0)) {
      for (const r of reads) {
        const d = parseISO(r.last_viewed_at);
        if (!isValid(d) || d < since) continue;
        const key = format(d, "yyyy-MM-dd");
        if (buckets.has(key)) {
          buckets.set(key, (buckets.get(key) ?? 0) + Math.max(1, r.view_count));
        }
      }
    }
    return [...buckets.entries()].map(([key, count]) => ({
      key,
      label: format(parseISO(key), "MMM d"),
      count,
    }));
  }, [activity, reads, since]);

  const viewers = useMemo(() => {
    return [...reads].sort(
      (a, b) =>
        new Date(b.last_viewed_at).getTime() -
        new Date(a.last_viewed_at).getTime(),
    );
  }, [reads]);

  const createdProfile = createdBy ? profiles[createdBy] : null;
  const editedProfile =
    (updatedBy ? profiles[updatedBy] : undefined) ?? createdProfile;

  return (
    <div className={cn("space-y-8", className)}>
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            Views ({totalViews.toLocaleString()} total)
          </h3>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 gap-1.5 rounded-full bg-sky-50 px-2.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
              >
                <CalendarIcon className="size-3.5" />
                {RANGE_LABEL[range]}
                <ChevronDownIcon className="size-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(Object.keys(RANGE_LABEL) as RangeKey[]).map((key) => (
                <DropdownMenuItem key={key} onSelect={() => setRange(key)}>
                  {RANGE_LABEL[key]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <ViewsChart points={dailyViews} />
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Viewers</h3>
        {!shareHistory ? (
          <div className="bg-muted/60 flex items-start gap-3 rounded-lg px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Show your view history</p>
              <p className="text-muted-foreground text-xs leading-snug">
                Page editors can see your view history for this page.{" "}
                <span className="underline underline-offset-2">Learn more</span>
              </p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 shrink-0 gap-1"
                >
                  Allow
                  <ChevronDownIcon className="size-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setShareHistory(true)}>
                  Allow for this page
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
        {viewers.length === 0 ? (
          <p className="text-muted-foreground text-sm">No viewers yet.</p>
        ) : (
          <ul className="space-y-1">
            {viewers.map((row) => {
              const profile = profiles[row.user_id];
              const name = profile?.display_name?.trim() ?? "Someone";
              return (
                <li
                  key={row.user_id}
                  className="flex items-center gap-2.5 rounded-md px-1 py-1.5"
                >
                  <Avatar className="size-7 shrink-0">
                    {profile?.avatar_url ? (
                      <AvatarImage src={profile.avatar_url} alt="" />
                    ) : null}
                    <AvatarFallback className="text-[10px]">
                      {discussionInitials(name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {name}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {relativeWhen(row.last_viewed_at)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold">Editors</h3>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs">Created by</p>
            <PersonRow
              profile={createdProfile}
              fallbackName="Someone"
              when={createdAt}
            />
          </div>
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs">Recently edited by</p>
            <PersonRow
              profile={editedProfile}
              fallbackName="Someone"
              when={updatedAt ?? createdAt}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

function PersonRow({
  profile,
  fallbackName,
  when,
}: {
  profile?: ProfileLite | null;
  fallbackName: string;
  when?: string | null;
}) {
  const name = profile?.display_name?.trim() ?? fallbackName;
  return (
    <div className="flex items-center gap-2.5 px-1">
      <Avatar className="size-7 shrink-0">
        {profile?.avatar_url ? (
          <AvatarImage src={profile.avatar_url} alt="" />
        ) : null}
        <AvatarFallback className="text-[10px]">
          {discussionInitials(name)}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {name}
      </span>
      <span className="text-muted-foreground shrink-0 text-xs">
        {relativeWhen(when)}
      </span>
    </div>
  );
}

function ViewsChart({
  points,
}: {
  points: { key: string; label: string; count: number }[];
}) {
  const max = Math.max(1, ...points.map((p) => p.count));
  const width = 320;
  const height = 120;
  const padX = 28;
  const padY = 16;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2 - 18;
  const coords = points.map((p, i) => {
    const x =
      points.length <= 1
        ? padX + innerW / 2
        : padX + (i / (points.length - 1)) * innerW;
    const y = padY + innerH - (p.count / max) * innerH;
    return { ...p, x, y };
  });
  const line = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.y}`)
    .join(" ");
  const peak = coords.reduce(
    (best, c) => (c.count >= best.count ? c : best),
    coords[0] ?? { key: "", label: "", count: 0, x: 0, y: 0 },
  );
  const labelPoints =
    coords.length <= 4
      ? coords
      : [
          coords[0],
          coords[Math.floor(coords.length / 2)],
          coords[coords.length - 1],
        ].filter(Boolean);

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="text-foreground h-36 w-full"
        role="img"
        aria-label="Views over time"
      >
        <text x={8} y={padY + 4} className="fill-muted-foreground text-[10px]">
          {max}
        </text>
        <text
          x={8}
          y={padY + innerH}
          className="fill-muted-foreground text-[10px]"
        >
          0
        </text>
        {peak.count > 0 ? (
          <>
            <line
              x1={peak.x}
              y1={padY}
              x2={peak.x}
              y2={padY + innerH}
              className="stroke-border"
              strokeWidth={1}
            />
            <path
              d={line}
              fill="none"
              className="stroke-foreground"
              strokeWidth={1.5}
            />
            <circle cx={peak.x} cy={peak.y} r={3} className="fill-foreground" />
          </>
        ) : (
          <line
            x1={padX}
            y1={padY + innerH}
            x2={padX + innerW}
            y2={padY + innerH}
            className="stroke-border"
            strokeWidth={1}
          />
        )}
        {labelPoints.map((c) =>
          c ? (
            <text
              key={c.key}
              x={c.x}
              y={height - 4}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {c.label}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}
