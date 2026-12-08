"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CalendarDays, GripVertical, Plus, Search } from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Skeleton } from "@acme/ui/skeleton";
import { StatusDot } from "@acme/ui/status-dot";
import { toast } from "@acme/ui/toast";

import type { ListState } from "../../data/list-query";
import type { CrmRow } from "../../hooks/use-crm";
import type { CrmObjectKey } from "../../registry";
import { formatCurrency, formatDate, str } from "../../data/format";
import {
  messageOf,
  useLookupTitles,
  useMembers,
  usePicklists,
  useRecordList,
  useSaveRecord,
  useWorkspace,
} from "../../hooks/use-crm";
import { CRM_OBJECTS, recordHref } from "../../registry";
import { asTone, OwnerCell } from "../components/primitives";
import { RecordFormDialog } from "../components/record-form";

const VISIBLE = 5;

/** Objects with a board, and the picklist field their columns come from. */
export const BOARD_FIELDS = {
  opportunity: "stage_name",
  case: "status",
} as const satisfies Partial<Record<CrmObjectKey, string>>;
export type BoardObject = keyof typeof BOARD_FIELDS;

export function hasBoard(object: CrmObjectKey): object is BoardObject {
  return object in BOARD_FIELDS;
}

function cardTitle(object: BoardObject, row: CrmRow): string {
  return object === "case"
    ? [row.case_number ? `#${str(row.case_number)}` : "", str(row.subject)]
        .filter(Boolean)
        .join(" ")
    : str(row.name);
}

/** Kanban of an object's records by its stage/status picklist. */
export function RecordBoard({
  object,
  state,
  q,
  setQ,
}: {
  object: BoardObject;
  state: ListState;
  q: string;
  setQ: (q: string) => void;
}) {
  const field = BOARD_FIELDS[object];
  const def = CRM_OBJECTS[object];
  const picklists = usePicklists();
  const workspace = useWorkspace();
  const currency = workspace.data?.currency_iso_code ?? "USD";
  const members = useMembers();
  const save = useSaveRecord(object);
  // The board shows every stage, so open-only views widen to all records.
  const boardState = useMemo<ListState>(
    () => ({
      ...state,
      view:
        state.view === "open" || state.view === "recent" ? "all" : state.view,
      page: 1,
      pageSize: 500,
    }),
    [state],
  );
  const list = useRecordList(object, boardState);
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor),
  );
  const stages = picklists.get(object, field);
  const rows = (list.data?.rows ?? []).map((r) =>
    moved[r.id] ? { ...r, [field]: moved[r.id] } : r,
  );
  const accounts = useLookupTitles(
    "account",
    rows.map((r) => r.account_id as string | null),
  );

  const onDragEnd = (e: DragEndEvent) => {
    const id = str(e.active.id);
    const stage = e.over ? str(e.over.id) : null;
    const row = rows.find((r) => r.id === id);
    if (!row || !stage || row[field] === stage) return;
    const title = cardTitle(object, row);
    setMoved((m) => ({ ...m, [id]: stage }));
    save.mutate(
      { id, values: { [field]: stage } },
      {
        onSuccess: () => toast.success(`Moved "${title}" to ${stage}.`),
        onError: (err) =>
          toast.error(`Couldn't move "${title}": ${messageOf(err)}`),
        onSettled: () =>
          setMoved((m) => {
            const { [id]: _, ...rest } = m;
            return rest;
          }),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search this list…"
            aria-label={`Search ${def.plural.toLowerCase()}`}
            className="h-8 w-56 pl-8"
          />
        </div>
        <span className="text-muted-foreground ml-auto text-sm">
          Drag a card by its handle, or focus the handle and use Space and the
          arrow keys.
        </span>
      </div>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4 lg:-mx-6 lg:px-6">
          {list.isLoading
            ? [0, 1, 2, 3].map((i) => (
                <Skeleton
                  key={i}
                  className="h-96 w-[300px] shrink-0 rounded-xl"
                />
              ))
            : stages.map((s) => {
                const cards = rows.filter((r) => r[field] === s.value);
                const sum = cards.reduce(
                  (t, r) => t + Number(r.amount ?? 0),
                  0,
                );
                const showAll = expanded.has(s.value);
                return (
                  <Column key={s.value} id={s.value}>
                    <div className="flex items-center gap-2 px-1">
                      <StatusDot tone={asTone(s.tone)} />
                      <span className="text-sm font-semibold">{s.label}</span>
                      <Badge
                        variant="outline"
                        className="h-5 rounded-full px-1.5"
                      >
                        {cards.length}
                      </Badge>
                      <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                        {object === "opportunity"
                          ? `Σ ${formatCurrency(sum, currency)}`
                          : null}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-6"
                        aria-label={`New ${def.label.toLowerCase()} in ${s.label}`}
                        onClick={() => setCreatingIn(s.value)}
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {(showAll ? cards : cards.slice(0, VISIBLE)).map((r) => (
                        <BoardCard
                          key={r.id}
                          object={object}
                          row={r}
                          account={accounts.get(str(r.account_id)) ?? ""}
                          currency={currency}
                          owner={
                            <OwnerCell
                              member={members.byId.get(str(r.owner_id))}
                              avatarOnly
                            />
                          }
                        />
                      ))}
                      {cards.length > VISIBLE && !showAll ? (
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-foreground px-1 py-1 text-left text-sm"
                          onClick={() =>
                            setExpanded(new Set([...expanded, s.value]))
                          }
                        >
                          + {cards.length - VISIBLE} more
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="text-muted-foreground hover:bg-muted flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm"
                        onClick={() => setCreatingIn(s.value)}
                      >
                        <Plus className="size-3.5" />
                        New {def.label}
                      </button>
                    </div>
                  </Column>
                );
              })}
        </div>
      </DndContext>
      {creatingIn ? (
        <RecordFormDialog
          object={object}
          open
          defaults={{ [field]: creatingIn }}
          onOpenChange={(o) => !o && setCreatingIn(null)}
        />
      ) : null}
    </div>
  );
}

function Column({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section
      ref={setNodeRef}
      aria-label={id}
      className={cn(
        "bg-muted/40 ring-foreground/10 flex w-[85vw] shrink-0 snap-start flex-col gap-3 self-start rounded-xl p-3 ring-1 sm:w-[300px]",
        isOver && "ring-primary/50 bg-primary-subtle",
      )}
    >
      {children}
    </section>
  );
}

function BoardCard({
  object,
  row,
  account,
  currency,
  owner,
}: {
  object: BoardObject;
  row: CrmRow;
  account: string;
  currency: string;
  owner: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: row.id });
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "bg-card ring-foreground/5 relative rounded-lg p-3 text-sm shadow-2xs ring-1",
        isDragging && "ring-primary z-10 rotate-1 shadow-lg ring-2",
      )}
    >
      <div className="flex items-start gap-2">
        <Link
          href={recordHref(object, row.id)}
          className="min-w-0 flex-1 font-semibold hover:underline"
        >
          {cardTitle(object, row)}
        </Link>
        <button
          type="button"
          className="text-muted-foreground hover:bg-muted -mr-1 rounded p-0.5"
          aria-label={`Move ${cardTitle(object, row)}`}
          {...listeners}
          {...attributes}
        >
          <GripVertical className="size-4" />
        </button>
      </div>
      {account ? (
        <div className="text-muted-foreground mt-0.5 truncate text-xs">
          {account}
        </div>
      ) : null}
      {object === "opportunity" && row.next_step ? (
        <div className="text-muted-foreground mt-1 truncate text-xs">
          {str(row.next_step)}
        </div>
      ) : null}
      {object === "opportunity" ? (
        <div className="mt-3 flex items-center gap-2 text-xs">
          <CalendarDays className="text-muted-foreground size-3.5" />
          <span className="text-muted-foreground">
            {formatDate(str(row.close_date), true)}
          </span>
          <span className="ml-auto font-semibold tabular-nums">
            {formatCurrency(row.amount as number | null, currency)}
          </span>
          {owner}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-2 text-xs">
          <CalendarDays className="text-muted-foreground size-3.5" />
          <span className="text-muted-foreground">
            {formatDate(str(row.created_at).slice(0, 10), true)}
          </span>
          {row.priority ? (
            <Badge variant="outline" className="h-5 px-1.5">
              {str(row.priority)}
            </Badge>
          ) : null}
          <span className="ml-auto" />
          {owner}
        </div>
      )}
    </div>
  );
}
