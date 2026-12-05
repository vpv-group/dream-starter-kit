"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  Columns3,
  GanttChart,
  LayoutDashboard,
  LayoutGrid,
  List,
  Newspaper,
  PieChart,
  Table2,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@acme/ui/sheet";
import { Switch } from "@acme/ui/switch";
import { cn } from "@acme/ui";

import type { NoteViewLayout, OpenIn, ViewConfig } from "../validators/view";

const LAYOUT_OPTIONS: {
  layout: NoteViewLayout;
  label: string;
  icon: LucideIcon;
}[] = [
  { layout: "table", label: "Table", icon: Table2 },
  { layout: "board", label: "Board", icon: Columns3 },
  { layout: "timeline", label: "Timeline", icon: GanttChart },
  { layout: "calendar", label: "Calendar", icon: CalendarDays },
  { layout: "list", label: "List", icon: List },
  { layout: "gallery", label: "Gallery", icon: LayoutGrid },
  { layout: "chart", label: "Chart", icon: PieChart },
  { layout: "feed", label: "Feed", icon: Newspaper },
  { layout: "dashboard", label: "Dashboard", icon: LayoutDashboard },
];

export interface NewViewSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: {
    name: string;
    layout: NoteViewLayout;
    config: ViewConfig;
  }) => Promise<void>;
  pending?: boolean;
}

export function NewViewSheet({
  open,
  onOpenChange,
  onCreate,
  pending,
}: NewViewSheetProps) {
  const [name, setName] = useState("");
  const [layout, setLayout] = useState<NoteViewLayout>("list");
  const [showPageIcon, setShowPageIcon] = useState(true);
  const [showTimelineByDate, setShowTimelineByDate] = useState(true);
  const [separateDates, setSeparateDates] = useState(false);
  const [showTable, setShowTable] = useState(true);
  const [openIn, setOpenIn] = useState<OpenIn>("full_page");

  const reset = () => {
    setName("");
    setLayout("list");
    setShowPageIcon(true);
    setShowTimelineByDate(true);
    setSeparateDates(false);
    setShowTable(true);
    setOpenIn("full_page");
  };

  const submit = async () => {
    const trimmed =
      name.trim() ||
      (LAYOUT_OPTIONS.find((l) => l.layout === layout)?.label ?? "View");
    const config: ViewConfig = {
      showPageIcon,
      showTimelineBy: showTimelineByDate ? "due_at" : "created_at",
      separateStartEndDates: separateDates,
      showTable,
      openIn,
      chartType: layout === "chart" ? "bar" : undefined,
    };
    await onCreate({ name: trimmed, layout, config });
    reset();
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>New view</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col gap-6 px-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="view-name">View name</Label>
            <Input
              id="view-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sprint board"
            />
          </div>
          <div className="space-y-2">
            <Label>Layout</Label>
            <div className="grid grid-cols-3 gap-2">
              {LAYOUT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const selected = layout === opt.layout;
                return (
                  <button
                    key={opt.layout}
                    type="button"
                    onClick={() => setLayout(opt.layout)}
                    className={cn(
                      "border-border hover:bg-muted/60 flex flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-xs transition-colors",
                      selected && "border-primary bg-primary/5 ring-primary/30 ring-1",
                    )}
                  >
                    <Icon className="size-5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-3">
            <ViewToggle
              label="Show page icon"
              checked={showPageIcon}
              onCheckedChange={setShowPageIcon}
            />
            <ViewToggle
              label="Show timeline by (Date)"
              checked={showTimelineByDate}
              onCheckedChange={setShowTimelineByDate}
            />
            <ViewToggle
              label="Separate start/end dates"
              checked={separateDates}
              onCheckedChange={setSeparateDates}
            />
            <ViewToggle
              label="Show table"
              checked={showTable}
              onCheckedChange={setShowTable}
            />
            <div className="space-y-2">
              <Label>Open pages in</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={openIn === "side_peek" ? "default" : "outline"}
                  onClick={() => setOpenIn("side_peek")}
                >
                  Side peek
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={openIn === "full_page" ? "default" : "outline"}
                  onClick={() => setOpenIn("full_page")}
                >
                  Full page
                </Button>
              </div>
            </div>
          </div>
        </div>
        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            Create view
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function ViewToggle({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label className="font-normal">{label}</Label>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}