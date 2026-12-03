"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import type { ErrorInfo, ReactNode } from "react";
import { Component, useMemo, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  IconCheck,
  IconDotsVertical,
  IconGripVertical,
  IconLayoutDashboard,
  IconPlus,
} from "@tabler/icons-react";

import type { ModWidgetEntry, WidgetSize } from "@acme/mod-kit/react";
import { useCurrentWorkspace } from "@acme/app";
import { useModWidgets } from "@acme/mod-kit/react";
import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@acme/ui/sheet";
import { toast } from "@acme/ui/toast";

import type { DashboardLayout, LayoutItem } from "../layout";
import {
  useSavedLayout,
  useSaveLayout,
  useStaffDefaultLayout,
} from "../hooks/use-dashboard-layout";
import {
  addable,
  addItem,
  moveItem,
  removeItem,
  resizeItem,
  resolveLayout,
  sameLayout,
  SIZE_LABELS,
} from "../layout";

/**
 * Grid cell spans for each size. One column below `sm`; two columns up to
 * `lg`, where a wide widget takes the whole row; four columns from `lg`.
 */
const SPAN: Record<WidgetSize, string> = {
  "1x1": "col-span-1 row-span-1",
  "2x1": "col-span-1 sm:col-span-2 row-span-1",
  "2x2": "col-span-1 sm:col-span-2 row-span-2",
};

export function DashboardPage() {
  const widgets = useModWidgets();
  const view = useCurrentWorkspace();
  const orgId = view.orgId;
  const readOnly = !!view.previewAsMember;

  const saved = useSavedLayout(orgId);
  const staffDefault = useStaffDefaultLayout();
  const save = useSaveLayout(orgId);

  const byKey = useMemo(
    () => new Map(widgets.map((w) => [w.key, w])),
    [widgets],
  );
  const resolved = useMemo(
    () =>
      resolveLayout({
        mine: saved.data,
        staffDefault: staffDefault.data,
        widgets,
      }),
    [saved.data, staffDefault.data, widgets],
  );
  const [draft, setDraft] = useState<DashboardLayout | null>(null);
  const [adding, setAdding] = useState(false);
  const editing = draft !== null;
  const layout = draft ?? resolved.layout;

  const loading = saved.isPending || staffDefault.isPending;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const onDragEnd = (e: DragEndEvent) => {
    if (!draft || !e.over || e.active.id === e.over.id) return;
    const from = draft.items.findIndex((i) => i.w === e.active.id);
    const to = draft.items.findIndex((i) => i.w === e.over?.id);
    if (from < 0 || to < 0) return;
    setDraft(moveItem(draft, from, to));
  };

  const finish = () => {
    if (!draft) return;
    const next = draft;
    setDraft(null);
    if (sameLayout(next, resolved.layout)) return;
    save.mutate(next, {
      onError: () => toast.error("Couldn't save your dashboard. Try again."),
    });
  };

  const reset = () => {
    setDraft(null);
    save.mutate(null, {
      onSuccess: () => toast.success("Dashboard reset to the default."),
      onError: () => toast.error("Couldn't reset your dashboard. Try again."),
    });
  };

  const toAdd = addable(layout, widgets);

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {editing ? (
          <>
            <span className="text-muted-foreground mr-auto text-sm">
              Drag widgets to reorder them. Use ⋮ to resize or remove one.
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAdding(true)}
              disabled={toAdd.length === 0}
            >
              <IconPlus /> Add widget
            </Button>
            {resolved.source === "mine" ? (
              <Button size="sm" variant="ghost" onClick={reset}>
                Reset to default
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={finish}>
              <IconCheck /> Done
            </Button>
          </>
        ) : readOnly ? null : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDraft(resolved.layout)}
            disabled={loading || widgets.length === 0}
          >
            <IconLayoutDashboard /> Customize
          </Button>
        )}
      </div>

      {loading ? (
        <Grid>
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-muted/50 col-span-1 row-span-1 animate-pulse rounded-xl"
            />
          ))}
        </Grid>
      ) : layout.items.length === 0 ? (
        <EmptyDashboard
          canAdd={!readOnly && widgets.length > 0}
          onAdd={() => {
            setDraft(layout);
            setAdding(true);
          }}
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
        >
          <SortableContext
            items={layout.items.map((i) => i.w)}
            strategy={rectSortingStrategy}
            disabled={!editing}
          >
            <Grid>
              {layout.items.map((item) => {
                const entry = byKey.get(item.w);
                if (!entry) return null;
                return (
                  <WidgetCell
                    key={item.w}
                    item={item}
                    entry={entry}
                    editing={editing}
                    workspaceId={orgId}
                    onResize={(size) =>
                      draft && setDraft(resizeItem(draft, item.w, size))
                    }
                    onRemove={() =>
                      draft && setDraft(removeItem(draft, item.w))
                    }
                  />
                );
              })}
            </Grid>
          </SortableContext>
        </DndContext>
      )}

      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Add a widget</SheetTitle>
            <SheetDescription>
              Widgets from the modules on this site. Added widgets go at the
              end; drag them where you want them.
            </SheetDescription>
          </SheetHeader>
          <ul className="flex flex-col gap-2 overflow-y-auto px-4 pb-4">
            {toAdd.map((w) => {
              const entry = byKey.get(w.key);
              const isNew =
                resolved.source !== "modules" && w.defaultOrder !== null;
              return (
                <li key={w.key}>
                  <button
                    type="button"
                    className="hover:bg-accent flex w-full flex-col items-start gap-1 rounded-lg border p-3 text-left"
                    onClick={() => {
                      setDraft(addItem(draft ?? layout, w));
                      setAdding(false);
                    }}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      {entry?.title ?? w.key}
                      {isNew ? <Badge variant="secondary">New</Badge> : null}
                    </span>
                    {entry?.description ? (
                      <span className="text-muted-foreground text-sm">
                        {entry.description}
                      </span>
                    ) : null}
                    <span className="text-muted-foreground text-xs">
                      {w.sizes.map((s) => SIZE_LABELS[s]).join(" · ")}
                    </span>
                  </button>
                </li>
              );
            })}
            {toAdd.length === 0 ? (
              <li className="text-muted-foreground text-sm">
                Every widget is already on your dashboard.
              </li>
            ) : null}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-flow-row-dense auto-rows-[minmax(11rem,auto)] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {children}
    </div>
  );
}

function WidgetCell({
  item,
  entry,
  editing,
  workspaceId,
  onResize,
  onRemove,
}: {
  item: LayoutItem;
  entry: ModWidgetEntry;
  editing: boolean;
  workspaceId: string | null;
  onResize: (size: WidgetSize) => void;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.w, disabled: !editing });
  const { Widget } = entry;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative min-h-0",
        SPAN[item.size],
        editing && "ring-dashed ring-border rounded-xl ring-2",
        isDragging && "z-10 opacity-80",
      )}
      data-widget={item.w}
      data-size={item.size}
    >
      {/* While arranging, the widget can't be clicked through to its links. */}
      <div
        className={cn("h-full", editing && "pointer-events-none select-none")}
      >
        <WidgetBoundary title={entry.title}>
          <Widget
            size={item.size}
            editing={editing}
            workspaceId={workspaceId}
          />
        </WidgetBoundary>
      </div>
      {editing ? (
        <div className="absolute top-2 right-2 flex gap-1">
          <Button
            ref={setActivatorNodeRef}
            size="icon"
            variant="secondary"
            className="size-8 cursor-grab"
            aria-label={`Move ${entry.title}`}
            {...attributes}
            {...listeners}
          >
            <IconGripVertical />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="secondary"
                className="size-8"
                aria-label={`${entry.title} options`}
              >
                <IconDotsVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {entry.sizes.length > 1 ? (
                <>
                  <DropdownMenuLabel>Size</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={item.size}
                    onValueChange={(v) => onResize(v as WidgetSize)}
                  >
                    {entry.sizes.map((s) => (
                      <DropdownMenuRadioItem key={s} value={s}>
                        {SIZE_LABELS[s]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem variant="destructive" onSelect={onRemove}>
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One widget that throws shows a small notice in its own cell instead of
 * taking down the whole dashboard.
 */
class WidgetBoundary extends Component<
  { title: string; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      `[dashboard] widget "${this.props.title}" failed`,
      error,
      info,
    );
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center rounded-xl border border-dashed p-4 text-center text-sm">
        {this.props.title} couldn’t load.
      </div>
    );
  }
}

function EmptyDashboard({
  canAdd,
  onAdd,
}: {
  canAdd: boolean;
  onAdd: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
      <IconLayoutDashboard className="text-muted-foreground size-8" />
      <p className="font-medium">Your dashboard is empty</p>
      <p className="text-muted-foreground max-w-sm text-sm">
        Add widgets from the modules on this site to see what matters to you
        here.
      </p>
      {canAdd ? (
        <Button size="sm" onClick={onAdd}>
          <IconPlus /> Add widget
        </Button>
      ) : null}
    </div>
  );
}
