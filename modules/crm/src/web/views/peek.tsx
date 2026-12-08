"use client";

import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  Maximize2,
  UserRoundCheck,
} from "lucide-react";

import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@acme/ui/sheet";
import { Skeleton } from "@acme/ui/skeleton";

import type { CrmObjectKey } from "../../registry";
import { str } from "../../data/format";
import { useRecord, useWorkspace } from "../../hooks/use-crm";
import { CRM_OBJECTS, recordHref } from "../../registry";
import { IconChip, OBJECT_ICONS } from "../components/primitives";
import { Timeline } from "../components/timeline";
import { Highlights, TasksCard } from "./record";

/** Side sheet showing a record without leaving the list (frame 02c). */
export function RecordPeek({
  object,
  id,
  ids,
  onClose,
  onNavigate,
  viewLabel,
}: {
  object: CrmObjectKey;
  id: string | null;
  ids: string[];
  onClose: () => void;
  onNavigate: (id: string) => void;
  viewLabel: string;
}) {
  const def = CRM_OBJECTS[object];
  const record = useRecord(object, id);
  const workspace = useWorkspace();
  const currency = workspace.data?.currency_iso_code ?? "USD";
  const idx = id ? ids.indexOf(id) : -1;
  const row = record.data;
  const Icon = OBJECT_ICONS[object];
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="flex-row items-center gap-1 border-b py-3 pr-12">
          <Button
            variant="outline"
            size="icon"
            className="size-7"
            aria-label="Previous record"
            disabled={idx <= 0}
            onClick={() => onNavigate(ids[idx - 1] ?? "")}
          >
            <ChevronUp />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7"
            aria-label="Next record"
            disabled={idx < 0 || idx >= ids.length - 1}
            onClick={() => onNavigate(ids[idx + 1] ?? "")}
          >
            <ChevronDown />
          </Button>
          <span className="text-muted-foreground ml-1 text-xs">
            {idx + 1} of {ids.length} in {viewLabel}
          </span>
          {id ? (
            <Button variant="outline" size="sm" className="ml-auto" asChild>
              <Link href={recordHref(object, id)}>
                <Maximize2 />
                Open full page
              </Link>
            </Button>
          ) : null}
          <SheetTitle className="sr-only">
            {row ? str(row[def.titleField], "") : def.label}
          </SheetTitle>
          <SheetDescription className="sr-only">
            Quick view of this {def.label.toLowerCase()}
          </SheetDescription>
        </SheetHeader>
        {!row ? (
          <div className="space-y-4 p-6">
            <Skeleton className="h-12" />
            <Skeleton className="h-48" />
          </div>
        ) : (
          <div className="flex flex-col gap-5 p-5">
            <div className="flex items-center gap-3">
              <IconChip icon={Icon} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="text-muted-foreground text-xs">
                  {def.label}
                  {row.type ? ` · ${str(row.type)}` : ""}
                </div>
                <div className="truncate text-lg font-semibold">
                  {str(row[def.titleField], "")}
                </div>
              </div>
              {row.linked_org_id || row.linked_user_id ? (
                <Badge variant="info" className="rounded-full">
                  <UserRoundCheck className="size-3" />
                  Signed up
                </Badge>
              ) : null}
            </div>
            <Highlights object={object} row={row} currency={currency} compact />
            {object !== "task" && object !== "note" && object !== "event" ? (
              <TasksCard object={object} id={row.id} canWrite compact />
            ) : null}
            <div>
              <div className="mb-2 text-sm font-semibold">Activity</div>
              <Timeline object={object} id={row.id} limit={5} dense />
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
