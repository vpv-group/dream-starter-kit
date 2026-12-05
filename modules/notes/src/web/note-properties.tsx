"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  CalendarIcon,
  ClockIcon,
  LinkIcon,
  ListIcon,
  MapPinIcon,
  PlusIcon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";

export interface NotePropertiesValue {
  createdAt?: string | null;
  /** Maps to note `due_at`. */
  dueAt?: string | null;
  place?: string | null;
  tags?: string[];
  linkUrl?: string | null;
}

interface NotePropertiesProps {
  value: NotePropertiesValue;
  onChange?: (patch: Partial<NotePropertiesValue>) => void;
  onAddProperty?: () => void;
  readOnly?: boolean;
  className?: string;
  showAddProperty?: boolean;
}

function Empty() {
  return <span className="text-muted-foreground">Empty</span>;
}

function formatWhen(iso: string | null | undefined, withTime = true) {
  if (!iso) return null;
  try {
    const d = parseISO(iso);
    if (!isValid(d)) return iso;
    return format(d, withTime ? "MMMM d, yyyy h:mm a" : "MMMM d, yyyy");
  } catch {
    return iso;
  }
}

/**
 * Notion-style property rows: Created (ro), Date, Place, Tags, URL, + Add a property.
 * Uses plain inputs (avoids Input `md:text-sm` override on large title pages).
 */
export function NoteProperties({
  value,
  onChange,
  onAddProperty,
  readOnly,
  className,
  showAddProperty = true,
}: NotePropertiesProps) {
  const tagsJoined = (value.tags ?? []).join(", ");
  const [tagDraft, setTagDraft] = useState(tagsJoined);
  const [prevTagsJoined, setPrevTagsJoined] = useState(tagsJoined);
  if (tagsJoined !== prevTagsJoined) {
    setPrevTagsJoined(tagsJoined);
    setTagDraft(tagsJoined);
  }

  const createdLabel = formatWhen(value.createdAt);

  return (
    <div className={cn("space-y-1 text-sm", className)}>
      <PropertyRow icon={<ClockIcon className="size-4" />} label="Created">
        {createdLabel ?? <Empty />}
      </PropertyRow>
      <PropertyRow icon={<CalendarIcon className="size-4" />} label="Date">
        {readOnly ? (
          (formatWhen(value.dueAt, false) ?? <Empty />)
        ) : (
          <input
            type="date"
            className="placeholder:text-muted-foreground h-8 w-full max-w-xs bg-transparent outline-none"
            value={value.dueAt ? value.dueAt.slice(0, 10) : ""}
            onChange={(e) => {
              const v = e.target.value;
              onChange?.({
                dueAt: v ? new Date(`${v}T12:00:00`).toISOString() : null,
              });
            }}
            aria-label="Date"
          />
        )}
      </PropertyRow>
      <PropertyRow icon={<MapPinIcon className="size-4" />} label="Place">
        {readOnly ? (
          value.place?.trim() ? (
            value.place
          ) : (
            <Empty />
          )
        ) : (
          <input
            className="placeholder:text-muted-foreground h-8 w-full bg-transparent outline-none"
            placeholder="Empty"
            value={value.place ?? ""}
            onChange={(e) => onChange?.({ place: e.target.value || null })}
            aria-label="Place"
          />
        )}
      </PropertyRow>
      <PropertyRow icon={<ListIcon className="size-4" />} label="Tags">
        {readOnly ? (
          value.tags?.length ? (
            value.tags.join(", ")
          ) : (
            <Empty />
          )
        ) : (
          <input
            className="placeholder:text-muted-foreground h-8 w-full bg-transparent outline-none"
            placeholder="Empty"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onBlur={() => {
              const tags = tagDraft
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean);
              onChange?.({ tags });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
            }}
            aria-label="Tags"
          />
        )}
      </PropertyRow>
      <PropertyRow icon={<LinkIcon className="size-4" />} label="URL">
        {readOnly ? (
          value.linkUrl?.trim() ? (
            <a
              href={value.linkUrl}
              target="_blank"
              rel="noreferrer"
              className="text-primary truncate underline-offset-2 hover:underline"
            >
              {value.linkUrl}
            </a>
          ) : (
            <Empty />
          )
        ) : (
          <input
            className="placeholder:text-muted-foreground h-8 w-full bg-transparent outline-none"
            placeholder="Empty"
            value={value.linkUrl ?? ""}
            onChange={(e) => onChange?.({ linkUrl: e.target.value || null })}
            aria-label="URL"
          />
        )}
      </PropertyRow>
      {showAddProperty && !readOnly ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground mt-1 h-8 px-2"
          onClick={() => {
            if (onAddProperty) onAddProperty();
            else toast("Custom properties coming soon");
          }}
        >
          <PlusIcon className="size-4" />
          Add a property
        </Button>
      ) : null}
    </div>
  );
}

function PropertyRow({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] items-center gap-2 py-0.5">
      <div className="text-muted-foreground flex items-center gap-2">
        {icon}
        <span>{label}</span>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
