"use client";

import { useMemo } from "react";
import { format, formatDistanceToNow, isValid, parseISO } from "date-fns";
import {
  EyeIcon,
  FilePenLineIcon,
  PencilLineIcon,
  PlusCircleIcon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";

import type {
  NoteActivityKind,
  NoteActivityRow,
  NoteReadRow,
} from "../hooks/use-note-analytics";
import type { ProfileLite } from "./discussion-board";
import { discussionInitials } from "./discussion-board";

function formatWhen(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    const d = parseISO(iso);
    if (!isValid(d)) return iso;
    return format(d, "MMM d, yyyy h:mm a");
  } catch {
    return iso;
  }
}

function relativeWhen(iso: string) {
  try {
    const d = parseISO(iso);
    if (!isValid(d)) return iso;
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return iso;
  }
}

const KIND_META: Record<
  NoteActivityKind,
  { label: string; icon: typeof EyeIcon }
> = {
  created: { label: "created this page", icon: PlusCircleIcon },
  viewed: { label: "viewed", icon: EyeIcon },
  edited: { label: "edited", icon: PencilLineIcon },
};

export interface NoteAnalyticsProps {
  createdAt?: string | null;
  updatedAt?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  activity: NoteActivityRow[];
  reads: NoteReadRow[];
  profiles?: Record<string, ProfileLite>;
  className?: string;
}

/**
 * Analytics tab: totals + last view/edit + visual activity timeline.
 */
export function NoteAnalytics({
  createdAt,
  updatedAt,
  createdBy,
  updatedBy,
  activity,
  reads,
  profiles = {},
  className,
}: NoteAnalyticsProps) {
  const totalViews = useMemo(
    () => reads.reduce((sum, r) => sum + (r.view_count || 0), 0),
    [reads],
  );

  const lastView = useMemo(() => {
    if (!reads.length) return null;
    const sorted = [...reads].sort(
      (a, b) =>
        new Date(b.last_viewed_at).getTime() -
        new Date(a.last_viewed_at).getTime(),
    );
    return sorted[0] ?? null;
  }, [reads]);

  const lastEditBy =
    (updatedBy ? profiles[updatedBy] : undefined) ??
    (createdBy ? profiles[createdBy] : undefined) ??
    null;

  const lastViewBy = lastView ? profiles[lastView.user_id] : null;

  const timeline = useMemo(() => {
    const rows = [...activity];
    if (createdAt && !rows.some((r) => r.kind === "created") && createdBy) {
      rows.push({
        id: "synthetic-created",
        note_id: "",
        workspace_id: "",
        actor_id: createdBy,
        kind: "created",
        created_at: createdAt,
      });
    }
    return rows.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [activity, createdAt, createdBy]);

  return (
    <div className={cn("space-y-6", className)}>
      <div className="grid grid-cols-2 gap-2">
        <StatCard
          label="Total views"
          value={totalViews.toLocaleString()}
          hint={`${reads.length} ${reads.length === 1 ? "viewer" : "viewers"}`}
        />
        <StatCard
          label="Last view"
          value={lastView ? relativeWhen(lastView.last_viewed_at) : "—"}
          hint={
            lastView
              ? `${lastViewBy?.display_name?.trim() ?? "Someone"} · ${formatWhen(lastView.last_viewed_at)}`
              : "No views yet"
          }
        />
        <StatCard
          label="Last edit"
          value={updatedAt ? relativeWhen(updatedAt) : "—"}
          hint={formatWhen(updatedAt)}
        />
        <StatCard
          label="Last edit by"
          value={lastEditBy?.display_name?.trim() ?? "—"}
          hint={formatWhen(updatedAt)}
          avatar={lastEditBy}
        />
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <FilePenLineIcon className="text-muted-foreground size-4" />
          <h3 className="text-sm font-medium">Activity</h3>
        </div>
        {timeline.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No activity recorded yet.
          </p>
        ) : (
          <ol className="relative space-y-0 border-s ps-4">
            {timeline.map((row) => {
              const meta = KIND_META[row.kind];
              const Icon = meta.icon;
              const actor = row.actor_id ? profiles[row.actor_id] : null;
              const name = actor?.display_name?.trim() ?? "Someone";
              return (
                <li key={row.id} className="relative pb-4 last:pb-0">
                  <span className="bg-background absolute -start-[21px] flex size-5 items-center justify-center rounded-full border">
                    <Icon className="text-muted-foreground size-3" />
                  </span>
                  <div className="flex items-start gap-2">
                    <Avatar className="size-7 shrink-0">
                      {actor?.avatar_url ? (
                        <AvatarImage src={actor.avatar_url} alt="" />
                      ) : null}
                      <AvatarFallback className="text-[10px]">
                        {discussionInitials(name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <span className="font-medium">{name}</span>{" "}
                        <span className="text-muted-foreground">
                          {meta.label}
                        </span>
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {formatWhen(row.created_at)} ·{" "}
                        {relativeWhen(row.created_at)}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  avatar,
}: {
  label: string;
  value: string;
  hint?: string;
  avatar?: ProfileLite | null;
}) {
  return (
    <div className="bg-background rounded-lg border px-3 py-2.5">
      <p className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
        {label}
      </p>
      <div className="mt-1 flex items-center gap-2">
        {avatar ? (
          <Avatar className="size-6">
            {avatar.avatar_url ? (
              <AvatarImage src={avatar.avatar_url} alt="" />
            ) : null}
            <AvatarFallback className="text-[10px]">
              {discussionInitials(avatar.display_name?.trim() ?? "?")}
            </AvatarFallback>
          </Avatar>
        ) : null}
        <p className="text-sm leading-snug font-semibold break-words">
          {value}
        </p>
      </div>
      {hint ? (
        <p className="text-muted-foreground mt-0.5 text-xs leading-snug break-words">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
