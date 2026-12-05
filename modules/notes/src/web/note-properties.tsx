"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  LinkIcon,
  ListIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@acme/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@acme/ui/popover";
import { toast } from "@acme/ui/toast";

export interface NotePropertiesValue {
  createdAt?: string | null;
  /** Maps to note `due_at`. */
  dueAt?: string | null;
  tags?: string[];
  linkUrl?: string | null;
}

interface NotePropertiesProps {
  value: NotePropertiesValue;
  onChange?: (patch: Partial<NotePropertiesValue>) => void;
  onAddProperty?: () => void;
  /** Workspace tag suggestions (other notes). */
  availableTags?: string[];
  readOnly?: boolean;
  className?: string;
  showAddProperty?: boolean;
}

const TAG_VARIANTS = [
  "secondary",
  "info",
  "success",
  "warning",
  "danger",
  "outline",
  "neutral",
] as const;

type TagVariant = (typeof TAG_VARIANTS)[number];

function tagVariant(tag: string): TagVariant {
  let h = 0;
  for (let i = 0; i < tag.length; i++) {
    h = (h * 31 + tag.charCodeAt(i)) >>> 0;
  }
  return TAG_VARIANTS[h % TAG_VARIANTS.length] ?? "outline";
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
 * Notion-style property rows: Created (ro), Date, Tags, URL, + Add a property.
 * Uses plain inputs (avoids Input `md:text-sm` override on large title pages).
 */
export function NoteProperties({
  value,
  onChange,
  onAddProperty,
  availableTags = [],
  readOnly,
  className,
  showAddProperty = true,
}: NotePropertiesProps) {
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
      <PropertyRow icon={<ListIcon className="size-4" />} label="Tags">
        <TagsField
          tags={value.tags ?? []}
          availableTags={availableTags}
          readOnly={readOnly}
          onChange={(tags) => onChange?.({ tags })}
        />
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

function TagsField({
  tags,
  availableTags,
  readOnly,
  onChange,
}: {
  tags: string[];
  availableTags: string[];
  readOnly?: boolean;
  onChange: (tags: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = useMemo(
    () =>
      tags
        .map((t) => t.trim())
        .filter(Boolean)
        .filter((t, i, arr) => arr.indexOf(t) === i),
    [tags],
  );

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const options = useMemo(() => {
    const set = new Set<string>();
    for (const t of availableTags) {
      const s = t.trim();
      if (s) set.add(s);
    }
    for (const t of selected) set.add(t);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [availableTags, selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((t) => t.toLowerCase().includes(q));
  }, [options, query]);

  const exactMatch = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return options.some((t) => t.toLowerCase() === q);
  }, [options, query]);

  const toggle = (tag: string) => {
    const next = selectedSet.has(tag)
      ? selected.filter((t) => t !== tag)
      : [...selected, tag];
    onChange(next);
  };

  const create = (raw: string) => {
    const tag = raw.trim();
    if (!tag) return;
    if (!selectedSet.has(tag)) onChange([...selected, tag]);
    setQuery("");
  };

  const remove = (tag: string) => {
    onChange(selected.filter((t) => t !== tag));
  };

  if (readOnly) {
    if (!selected.length) return <Empty />;
    return (
      <div className="flex flex-wrap gap-1.5">
        {selected.map((tag) => (
          <Badge key={tag} variant={tagVariant(tag)}>
            {tag}
          </Badge>
        ))}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {selected.map((tag) => (
        <Badge key={tag} variant={tagVariant(tag)} className="pr-1">
          {tag}
          <button
            type="button"
            className="hover:bg-foreground/10 rounded-full p-0.5"
            aria-label={`Remove ${tag}`}
            onClick={(e) => {
              e.stopPropagation();
              remove(tag);
            }}
          >
            <XIcon className="size-3" />
          </button>
        </Badge>
      ))}
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "text-muted-foreground hover:text-foreground inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-sm",
              !selected.length && "text-muted-foreground",
            )}
            aria-label="Edit tags"
          >
            {selected.length ? (
              <>
                <PlusIcon className="size-3.5" />
                Add
              </>
            ) : (
              "Empty"
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-72 p-0"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const root = e.currentTarget as HTMLElement | null;
            requestAnimationFrame(() => {
              root
                ?.querySelector<HTMLInputElement>("[data-slot=command-input]")
                ?.focus();
            });
          }}
        >
          <Command shouldFilter={false}>
            {selected.length ? (
              <div className="flex flex-wrap gap-1.5 border-b p-2">
                {selected.map((tag) => (
                  <Badge key={tag} variant={tagVariant(tag)} className="pr-1">
                    {tag}
                    <button
                      type="button"
                      tabIndex={-1}
                      className="hover:bg-foreground/10 rounded-full p-0.5"
                      aria-label={`Remove ${tag}`}
                      onClick={() => remove(tag)}
                    >
                      <XIcon className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            ) : null}
            <CommandInput
              value={query}
              onValueChange={setQuery}
              placeholder="Select an option or create one"
            />
            <CommandList>
              <CommandEmpty>
                {query.trim() ? (
                  <button
                    type="button"
                    className="hover:bg-accent w-full px-2 py-1.5 text-left text-sm"
                    onClick={() => create(query)}
                  >
                    Create &ldquo;{query.trim()}&rdquo;
                  </button>
                ) : (
                  "No tags yet."
                )}
              </CommandEmpty>
              <CommandGroup>
                {filtered.map((tag) => {
                  const isOn = selectedSet.has(tag);
                  return (
                    <CommandItem
                      key={tag}
                      value={tag}
                      onSelect={() => toggle(tag)}
                    >
                      <CheckIcon
                        className={cn(
                          "size-4",
                          isOn ? "opacity-100" : "opacity-0",
                        )}
                      />
                      <Badge variant={tagVariant(tag)}>{tag}</Badge>
                    </CommandItem>
                  );
                })}
                {query.trim() && !exactMatch ? (
                  <CommandItem
                    value={`__create_${query.trim()}`}
                    onSelect={() => create(query)}
                  >
                    <PlusIcon className="size-4" />
                    Create &ldquo;{query.trim()}&rdquo;
                  </CommandItem>
                ) : null}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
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

/** Unique tags across notes for suggestion lists. */
export function collectWorkspaceTags(
  notes: { tags?: string[] | null }[],
): string[] {
  const set = new Set<string>();
  for (const note of notes) {
    for (const tag of note.tags ?? []) {
      const t = tag.trim();
      if (t) set.add(t);
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}
