"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronsUpDown, Plus, Search, X } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Checkbox } from "@acme/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@acme/ui/command";
import { Input } from "@acme/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@acme/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { StatusDot } from "@acme/ui/status-dot";
import { Textarea } from "@acme/ui/textarea";

import type { CrmRow } from "../../hooks/use-crm";
import type { CrmObjectKey, FieldDef } from "../../registry";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  str,
  websiteHref,
} from "../../data/format";
import {
  memberName,
  useLookupSearch,
  useLookupTitles,
  useMembers,
  usePicklists,
} from "../../hooks/use-crm";
import { CRM_OBJECTS, recordHref } from "../../registry";
import { asTone, OwnerCell, PersonAvatar, ToneBadge } from "./primitives";

export function fieldValue(row: CrmRow, fd: FieldDef): unknown {
  if (fd.custom)
    return (row.custom_fields as Record<string, unknown> | null)?.[fd.column];
  return row[fd.column];
}

const NONE = "__none__";

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

/** Read-only value of one field, formatted by type. */
export function FieldValue({
  object,
  fd,
  value,
  currency = "USD",
  variant = "text",
}: {
  object: CrmObjectKey;
  fd: FieldDef;
  value: unknown;
  currency?: string;
  /** `badge` renders picklists as tone badges; `dot` as dot + label. */
  variant?: "text" | "badge" | "dot";
}) {
  const picklists = usePicklists();
  const members = useMembers();
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  ) {
    return <span className="text-muted-foreground">—</span>;
  }
  switch (fd.type) {
    case "currency":
      return (
        <span className="tabular-nums">
          {formatCurrency(value as number, currency, { cents: true })}
        </span>
      );
    case "number":
      return (
        <span className="tabular-nums">{formatNumber(value as number)}</span>
      );
    case "percent":
      return <span className="tabular-nums">{`${str(value)}%`}</span>;
    case "date":
      return <>{formatDate(str(value))}</>;
    case "datetime":
      return <>{formatDateTime(str(value))}</>;
    case "checkbox":
      return <>{value === true ? "Yes" : "No"}</>;
    case "email":
      return (
        <a className="text-link hover:underline" href={`mailto:${str(value)}`}>
          {str(value)}
        </a>
      );
    case "phone":
      return (
        <a className="hover:underline" href={`tel:${str(value)}`}>
          {str(value)}
        </a>
      );
    case "url":
      return (
        <a
          className="text-link hover:underline"
          href={websiteHref(str(value))}
          target="_blank"
          rel="noreferrer noopener"
        >
          {str(value).replace(/^https?:\/\//, "")}
        </a>
      );
    case "user":
      return <OwnerCell member={members.byId.get(str(value))} />;
    case "lookup":
      return fd.lookup ? (
        <LookupLink object={fd.lookup} id={str(value)} />
      ) : (
        <>{str(value)}</>
      );
    case "multi_picklist": {
      const values = Array.isArray(value)
        ? (value as unknown[]).map((v) => str(v))
        : str(value).split(";").filter(Boolean);
      if (variant === "badge" || variant === "dot")
        return (
          <span className="inline-flex flex-wrap gap-1">
            {values.map((v) => {
              const pv = fd.picklistField
                ? picklists.find(object, fd.picklistField, v)
                : undefined;
              return (
                <ToneBadge key={v} tone={pv?.tone}>
                  {pv?.label ?? v}
                </ToneBadge>
              );
            })}
          </span>
        );
      return <>{values.join(", ")}</>;
    }
    case "picklist": {
      const pv = fd.picklistField
        ? picklists.find(object, fd.picklistField, value)
        : undefined;
      const label = pv?.label ?? str(value);
      if (variant === "badge")
        return <ToneBadge tone={pv?.tone}>{label}</ToneBadge>;
      if (variant === "dot")
        return (
          <ToneBadge tone={pv?.tone} dot>
            {label}
          </ToneBadge>
        );
      return <>{label}</>;
    }
    case "long_text":
      return <span className="whitespace-pre-wrap">{str(value)}</span>;
    default:
      return <>{str(value)}</>;
  }
}

export function LookupLink({
  object,
  id,
}: {
  object: CrmObjectKey;
  id: string;
}) {
  const titles = useLookupTitles(object, [id]);
  const title = titles.get(id);
  return (
    <Link
      href={recordHref(object, id)}
      className="text-link font-medium hover:underline"
    >
      {title ?? "…"}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export interface FieldInputProps {
  object: CrmObjectKey;
  fd: FieldDef;
  value: unknown;
  onChange: (value: unknown) => void;
  invalid?: boolean;
  id?: string;
  /** Opportunity stages are scoped to the record's pipeline. */
  pipelineId?: string | null;
  autoFocus?: boolean;
  onCreateLookup?: (object: CrmObjectKey) => void;
}

export function FieldInput(props: FieldInputProps) {
  const { fd, value, onChange, invalid, id, autoFocus } = props;
  const common = {
    id,
    "aria-invalid": invalid === true ? true : undefined,
    autoFocus,
  };
  switch (fd.type) {
    case "long_text":
      return (
        <Textarea
          {...common}
          rows={3}
          value={(value as string | null) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "checkbox":
      return (
        <div className="flex h-9 items-center">
          <Checkbox
            id={id}
            checked={value === true}
            onCheckedChange={(v) => onChange(v === true)}
          />
        </div>
      );
    case "picklist":
      return <PicklistInput {...props} />;
    case "multi_picklist":
      return <MultiPicklistInput {...props} />;
    case "lookup":
      return <LookupInput {...props} />;
    case "user":
      return <UserInput {...props} />;
    case "date":
      return (
        <Input
          {...common}
          type="date"
          value={(value as string | null) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "datetime":
      return (
        <Input
          {...common}
          type="datetime-local"
          value={toLocalInput(value as string | null)}
          onChange={(e) =>
            onChange(
              e.target.value ? new Date(e.target.value).toISOString() : null,
            )
          }
        />
      );
    case "number":
    case "currency":
    case "percent":
      return (
        <Input
          {...common}
          inputMode="decimal"
          type="number"
          step={fd.type === "number" ? 1 : "any"}
          value={value === null || value === undefined ? "" : str(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    default:
      return (
        <>
          <Input
            {...common}
            type={
              fd.type === "email"
                ? "email"
                : fd.type === "url"
                  ? "url"
                  : fd.type === "phone"
                    ? "tel"
                    : "text"
            }
            maxLength={fd.maxLength}
            list={fd.suggestions ? `${id}-suggestions` : undefined}
            value={(value as string | null) ?? ""}
            onChange={(e) => onChange(e.target.value)}
          />
          {fd.suggestions ? (
            <datalist id={`${id}-suggestions`}>
              {fd.suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          ) : null}
        </>
      );
  }
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => str(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function PicklistInput({
  object,
  fd,
  value,
  onChange,
  invalid,
  id,
  pipelineId,
}: FieldInputProps) {
  const picklists = usePicklists();
  const options = fd.picklistField
    ? picklists
        .get(object, fd.picklistField, { pipelineId })
        .map((v) => ({ value: v.value, label: v.label, tone: v.tone }))
    : (fd.options ?? []).map((v) => ({ value: v, label: v, tone: "neutral" }));
  const current = typeof value === "string" && value ? value : NONE;
  // Keep an inactive current value selectable so editing doesn't drop it.
  if (current !== NONE && !options.some((o) => o.value === current)) {
    options.unshift({ value: current, label: current, tone: "neutral" });
  }
  return (
    <Select
      value={current}
      onValueChange={(v) => onChange(v === NONE ? null : v)}
    >
      <SelectTrigger
        id={id}
        aria-invalid={invalid === true ? true : undefined}
        className="w-full"
      >
        <SelectValue placeholder="--None--" />
      </SelectTrigger>
      <SelectContent>
        {!fd.required ? (
          <SelectItem value={NONE}>
            <span className="text-muted-foreground">--None--</span>
          </SelectItem>
        ) : null}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            <span className="inline-flex items-center gap-2">
              <StatusDot tone={asTone(o.tone)} />
              {o.label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Multi-select picklist (case labels, custom multi-select fields). */
function MultiPicklistInput({
  object,
  fd,
  value,
  onChange,
  invalid,
  id,
}: FieldInputProps) {
  const picklists = usePicklists();
  const [open, setOpen] = useState(false);
  const options = fd.picklistField
    ? picklists
        .get(object, fd.picklistField)
        .map((v) => ({ value: v.value, label: v.label, tone: v.tone }))
    : (fd.options ?? []).map((v) => ({ value: v, label: v, tone: "neutral" }));
  const selected = Array.isArray(value)
    ? (value as unknown[]).map((v) => str(v))
    : [];
  for (const v of selected)
    if (!options.some((o) => o.value === v))
      options.push({ value: v, label: v, tone: "neutral" });
  const toggle = (v: string) =>
    onChange(
      selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v],
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid === true ? true : undefined}
          className="h-auto min-h-9 w-full justify-between font-normal"
        >
          {selected.length ? (
            <span className="flex flex-wrap gap-1">
              {selected.map((v) => (
                <ToneBadge
                  key={v}
                  tone={options.find((o) => o.value === v)?.tone}
                >
                  {options.find((o) => o.value === v)?.label ?? v}
                </ToneBadge>
              ))}
            </span>
          ) : (
            <span className="text-muted-foreground">--None--</span>
          )}
          <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0">
        <Command>
          <CommandInput placeholder={`Filter ${fd.label.toLowerCase()}`} />
          <CommandList>
            <CommandEmpty>No matches.</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.label}
                  onSelect={() => toggle(o.value)}
                >
                  <Check
                    className={cn(
                      "size-4",
                      selected.includes(o.value) ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <StatusDot tone={asTone(o.tone)} />
                  {o.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function LookupInput({
  fd,
  value,
  onChange,
  invalid,
  id,
  onCreateLookup,
}: FieldInputProps) {
  const target = fd.lookup ?? "account";
  const def = CRM_OBJECTS[target];
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const results = useLookupSearch(target, q, open);
  const titles = useLookupTitles(target, [value as string | null]);
  const selected = typeof value === "string" ? titles.get(value) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid === true ? true : undefined}
          className="w-full justify-between font-normal"
        >
          <span
            className={cn(
              "flex items-center gap-2 truncate",
              !value && "text-muted-foreground",
            )}
          >
            <Search className="size-3.5 opacity-60" />
            {value ? (selected ?? "…") : `Search ${def.plural}…`}
          </span>
          {value ? (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear"
              className="hover:bg-muted rounded p-0.5"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") onChange(null);
              }}
            >
              <X className="size-3.5" />
            </span>
          ) : (
            <ChevronsUpDown className="size-3.5 opacity-50" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) p-0"
        align="start"
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={`Search ${def.plural}…`}
            value={q}
            onValueChange={setQ}
          />
          <CommandList>
            <CommandEmpty>
              {results.isFetching
                ? "Searching…"
                : `No ${def.plural.toLowerCase()} found.`}
            </CommandEmpty>
            <CommandGroup heading={def.plural}>
              {(results.data ?? []).map((r) => (
                <CommandItem
                  key={r.id}
                  value={r.id}
                  onSelect={() => {
                    onChange(r.id);
                    setOpen(false);
                  }}
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">
                      {str(r[def.titleField], "")}
                    </span>
                    <span className="text-muted-foreground truncate text-xs">
                      {def.subtitleFields
                        .map((c) => r[c])
                        .filter(
                          (v) => v !== null && v !== undefined && v !== "",
                        )
                        .map(String)
                        .join(" · ")}
                    </span>
                  </div>
                  {value === r.id ? <Check className="size-4" /> : null}
                </CommandItem>
              ))}
            </CommandGroup>
            {onCreateLookup ? (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    onSelect={() => {
                      setOpen(false);
                      onCreateLookup(target);
                    }}
                  >
                    <Plus className="size-4" />
                    New {def.label}
                  </CommandItem>
                </CommandGroup>
              </>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function UserInput({ value, onChange, invalid, id }: FieldInputProps) {
  const members = useMembers();
  const [open, setOpen] = useState(false);
  const current =
    typeof value === "string" ? members.byId.get(value) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid === true ? true : undefined}
          className="w-full justify-between font-normal"
        >
          {current ? (
            <OwnerCell member={current} />
          ) : (
            <span className="text-muted-foreground flex items-center gap-2">
              <Search className="size-3.5" />
              Search people…
            </span>
          )}
          <ChevronsUpDown className="size-3.5 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder="Search people…" />
          <CommandList>
            <CommandEmpty>No CRM members found.</CommandEmpty>
            <CommandGroup heading="People">
              {(members.data ?? [])
                .filter((m) => m.role !== "read_only")
                .map((m) => (
                  <CommandItem
                    key={m.user_id}
                    value={`${memberName(m)} ${m.email ?? ""}`}
                    onSelect={() => {
                      onChange(m.user_id);
                      setOpen(false);
                    }}
                  >
                    <PersonAvatar
                      name={memberName(m)}
                      src={m.avatar_url}
                      size="xs"
                    />
                    <span className="flex-1 truncate">{memberName(m)}</span>
                    <span className="text-muted-foreground truncate text-xs">
                      {m.email}
                    </span>
                    {value === m.user_id ? <Check className="size-4" /> : null}
                  </CommandItem>
                ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
