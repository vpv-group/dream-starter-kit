"use client";

import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import {
  ArrowRightLeft,
  Bell,
  Building2,
  CalendarDays,
  CircleCheck,
  CreditCard,
  GitMerge,
  History,
  KeyRound,
  LogIn,
  Mail,
  MailCheck,
  StickyNote,
  UserPlus,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Skeleton } from "@acme/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@acme/ui/toggle-group";

import type { TimelineItem } from "../../hooks/use-crm";
import type { CrmObjectKey } from "../../registry";
import {
  formatDate,
  formatDateTime,
  relativeDay,
  str,
  todayIso,
} from "../../data/format";
import { markdownPreview } from "../../data/markdown";
import {
  memberName,
  useLookupTitles,
  useMembers,
  useTimeline,
} from "../../hooks/use-crm";
import { CRM_OBJECTS } from "../../registry";
import { ErrorAlert, IconChip, PersonAvatar } from "./primitives";

const EVENT_ICONS: Record<string, LucideIcon> = {
  task: CircleCheck,
  event: CalendarDays,
  note: StickyNote,
  email: Mail,
  history: History,
  signed_up: UserPlus,
  signed_in: LogIn,
  joined_org: Building2,
  org_created: Building2,
  notification: Bell,
  lead_converted: ArrowRightLeft,
  merged: GitMerge,
  subscribed: CreditCard,
  payment_failed: CreditCard,
  cancelled: CreditCard,
  billing: CreditCard,
  password_changed: KeyRound,
  email_confirmed: MailCheck,
};

export type TimelineFilter =
  "all" | "activity" | "email" | "product" | "history";

const FILTER_KINDS: Record<
  Exclude<TimelineFilter, "all">,
  (k: string) => boolean
> = {
  activity: (k) => k === "task" || k === "event" || k === "note",
  email: (k) => k === "email",
  history: (k) => k === "history",
  product: (k) => !["task", "event", "note", "email", "history"].includes(k),
};

function fieldLabel(object: CrmObjectKey, field: string): string {
  return (
    CRM_OBJECTS[object].fields.find((f) => f.column === field)?.label ?? field
  );
}

export function Timeline({
  object,
  id,
  limit = 50,
  filterable = false,
  dense = false,
}: {
  object: CrmObjectKey;
  id: string;
  limit?: number;
  filterable?: boolean;
  dense?: boolean;
}) {
  const timeline = useTimeline(object, id, limit);
  const members = useMembers();
  const [filter, setFilter] = useState<TimelineFilter>("all");
  const today = todayIso();
  const items = (timeline.data ?? []).filter(
    (it) => filter === "all" || FILTER_KINDS[filter](it.kind),
  );

  const actor = (it: TimelineItem) =>
    it.actor_id ? members.byId.get(it.actor_id) : undefined;

  return (
    <div className="flex flex-col gap-3">
      {filterable ? (
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={filter}
          onValueChange={(v) => v && setFilter(v as TimelineFilter)}
          className="flex-wrap justify-start"
        >
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          <ToggleGroupItem value="activity">
            Tasks, meetings &amp; notes
          </ToggleGroupItem>
          <ToggleGroupItem value="email">Emails</ToggleGroupItem>
          <ToggleGroupItem value="product">Product</ToggleGroupItem>
          <ToggleGroupItem value="history">Field history</ToggleGroupItem>
        </ToggleGroup>
      ) : null}
      {timeline.isError ? (
        <ErrorAlert
          title="We couldn't load the activity."
          error={timeline.error}
          onRetry={() => void timeline.refetch()}
        />
      ) : null}
      {timeline.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      ) : null}
      {!timeline.isLoading && items.length === 0 ? (
        <p className="text-muted-foreground py-6 text-center text-sm">
          No activity yet.
        </p>
      ) : null}
      <ol className={cn("flex flex-col", dense ? "divide-y" : "gap-4")}>
        {items.map((it) => {
          const who = actor(it);
          const name = who ? memberName(who) : null;
          const Icon = EVENT_ICONS[it.kind] ?? History;
          const meta = it.meta;
          let line: React.ReactNode;
          switch (it.kind) {
            case "task":
              line = (
                <>
                  {name ? <b className="font-medium">{name}</b> : "Someone"}{" "}
                  {meta.closed ? "completed" : "has a task"}{" "}
                  <b className="font-medium">{it.title}</b>
                </>
              );
              break;
            case "event":
              line = (
                <>
                  Meeting <b className="font-medium">{it.title}</b>
                  {meta.source === "google" ? (
                    <span className="text-muted-foreground">
                      {" "}
                      · Google Calendar
                    </span>
                  ) : null}
                </>
              );
              break;
            case "note":
              line = (
                <>
                  {name ? <b className="font-medium">{name}</b> : "Someone"}{" "}
                  added a note <b className="font-medium">{it.title}</b>
                </>
              );
              break;
            case "email":
              line = (
                <>
                  {meta.incoming ? "Received" : "Sent"}{" "}
                  <b className="font-medium">{it.title}</b>
                  {meta.source === "auth" ? (
                    <Badge variant="outline" className="ml-2 h-5 rounded-full">
                      System email
                    </Badge>
                  ) : null}
                </>
              );
              break;
            case "history":
              line = (
                <>
                  {name ? <b className="font-medium">{name}</b> : "The system"}{" "}
                  changed{" "}
                  <b className="font-medium">
                    {fieldLabel(object, str(meta.field))}
                  </b>
                  {meta.new ? (
                    <>
                      {" "}
                      to{" "}
                      <b className="font-medium">
                        <HistoryValue
                          object={object}
                          field={str(meta.field)}
                          value={str(meta.new)}
                        />
                      </b>
                    </>
                  ) : null}
                </>
              );
              break;
            default:
              line = <b className="font-medium">{it.title}</b>;
          }
          const body =
            it.kind === "note"
              ? markdownPreview(it.body)
              : it.kind === "history"
                ? null
                : it.body;
          return (
            <li
              key={`${it.kind}-${it.id}`}
              className={cn("flex items-start gap-3", dense && "py-2.5")}
            >
              {name && dense ? (
                <PersonAvatar name={name} src={who?.avatar_url} />
              ) : (
                <IconChip
                  icon={Icon}
                  className={dense ? "size-6 [&_svg]:size-3" : undefined}
                />
              )}
              <div className="min-w-0 flex-1 text-sm">
                <div className="truncate">{line}</div>
                {body && !dense ? (
                  <div className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
                    {body}
                  </div>
                ) : null}
                {!dense && it.kind === "email" && meta.to ? (
                  <div className="text-muted-foreground text-xs">
                    To {str(meta.to)}
                  </div>
                ) : null}
              </div>
              <time
                className="text-muted-foreground shrink-0 text-xs"
                dateTime={it.occurred_at}
                title={formatDateTime(it.occurred_at)}
              >
                {relativeDay(it.occurred_at.slice(0, 10), today) ||
                  formatDate(it.occurred_at, true)}
              </time>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A field-history value: lookups and owners show names, not ids. */
function HistoryValue({
  object,
  field,
  value,
}: {
  object: CrmObjectKey;
  field: string;
  value: string;
}) {
  const fd = CRM_OBJECTS[object].fields.find((f) => f.column === field);
  const members = useMembers();
  const titles = useLookupTitles(
    fd?.lookup ?? "account",
    fd?.type === "lookup" ? [value] : [],
  );
  if (fd?.type === "user") return <>{memberName(members.byId.get(value))}</>;
  if (fd?.type === "lookup") return <>{titles.get(value) ?? "a record"}</>;
  return <>{value}</>;
}
