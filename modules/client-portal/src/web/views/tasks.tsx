"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ListChecks, Search } from "lucide-react";

import { cn } from "@acme/ui";
import { Card, CardContent } from "@acme/ui/card";
import { Checkbox } from "@acme/ui/checkbox";
import { Input } from "@acme/ui/input";
import { Skeleton } from "@acme/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";
import { toast } from "@acme/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@acme/ui/toggle-group";

import type { PortalTask, TaskFilter, TaskScope } from "../../types";
import { formatDate } from "../../format";
import {
  messageOf,
  useCompleteTask,
  usePortalMe,
  useTasks,
} from "../../hooks/use-portal";
import { PriorityBadge } from "../components/badges";
import {
  EmptyState,
  ErrorAlert,
  PageHeader,
  ToneBadge,
} from "../components/primitives";

const FILTERS: { value: TaskFilter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "closed", label: "Completed" },
  { value: "all", label: "All" },
];

function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Today as `YYYY-MM-DD` in the viewer's time zone. */
function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Tasks: CRM tasks your team shared with the client (crm 1.5 "Visible to
 * Client"). My Tasks (`scope="mine"`) are the ones the client owes
 * ("Assigned to Client"), which they can mark done; All Tasks
 * (`scope="all"`) adds the rest your team shared with them. Staff ("All
 * workspaces") see every portal client's tasks, with the client's name.
 */
export function PortalTasks({ scope }: { scope: TaskScope }) {
  const me = usePortalMe().data;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filter: TaskFilter =
    FILTERS.find((f) => f.value === params.get("filter"))?.value ?? "open";
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const tasks = useTasks(scope, filter, query, 100);
  const complete = useCompleteTask();

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`);
  };

  const staff = !!me?.is_staff;
  if (!me || (!me.client && !staff)) return null;
  // Staff previewing a workspace see it read-only (011).
  const readOnly = !!me.preview;
  const rows = tasks.data?.rows ?? [];
  const showContact = staff || me.client?.visibility === "account";
  const today = todayIso();
  const mine = scope === "mine";

  const title = mine ? "My Tasks" : "All Tasks";
  const description = staff
    ? mine
      ? "Tasks clients owe, across all workspaces."
      : "Every task shared with clients, across all workspaces."
    : mine
      ? "Action items our team is waiting on from you. Tick one off when it's done."
      : "Everything our team is working on with you, and what's waiting on you.";

  const toggle = (t: PortalTask, done: boolean) =>
    complete.mutate(
      { id: t.id, done },
      {
        onSuccess: () =>
          toast.success(done ? "Marked as done." : "Task reopened."),
        onError: (e) => toast.error(messageOf(e)),
      },
    );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={title} description={description} />
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={filter}
          onValueChange={(v) =>
            v && setParam("filter", v === "open" ? null : v)
          }
          aria-label="Filter tasks"
        >
          {FILTERS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value}>
              {f.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tasks…"
            aria-label="Search tasks"
            className="h-8 w-56 pl-8"
          />
        </div>
      </div>

      {tasks.isError ? (
        <ErrorAlert
          title="We couldn't load your tasks."
          error={tasks.error}
          onRetry={() => void tasks.refetch()}
        />
      ) : tasks.isLoading ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : rows.length === 0 ? (
        <Card variant="framed">
          <CardContent>
            <EmptyState
              icon={ListChecks}
              title={query ? "No tasks match" : "No tasks here"}
              description={
                query
                  ? "Try another search, or look in All."
                  : filter === "closed"
                    ? "Completed tasks appear here."
                    : mine
                      ? staff
                        ? "Tasks assigned to clients in the CRM appear here."
                        : "Nothing is waiting on you right now."
                      : staff
                        ? "Tasks marked Visible to Client in the CRM appear here."
                        : "When our team shares a task with you, it appears here."
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Card variant="framed" className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pl-4">
                  <span className="sr-only">Done</span>
                </TableHead>
                <TableHead>Task</TableHead>
                {staff ? (
                  <TableHead className="hidden md:table-cell">Client</TableHead>
                ) : null}
                <TableHead>Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Priority</TableHead>
                <TableHead className="hidden lg:table-cell">Owner</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((t) => {
                const overdue =
                  !t.is_closed && !!t.due_date && t.due_date < today;
                const canToggle =
                  t.can_complete && !readOnly && !complete.isPending;
                return (
                  <TableRow key={t.id}>
                    <TableCell className="pl-4">
                      <Checkbox
                        checked={t.is_closed}
                        disabled={!canToggle}
                        title={
                          t.can_complete
                            ? undefined
                            : "Our team completes this task."
                        }
                        aria-label={
                          t.is_closed
                            ? `Reopen "${t.subject ?? "task"}"`
                            : `Mark "${t.subject ?? "task"}" done`
                        }
                        onCheckedChange={(v) => toggle(t, v === true)}
                      />
                    </TableCell>
                    <TableCell className="max-w-0 min-w-56">
                      <div
                        className={cn(
                          "truncate font-medium",
                          t.is_closed && "text-muted-foreground line-through",
                        )}
                      >
                        {t.subject ?? "Untitled task"}
                      </div>
                      {t.description ? (
                        <div className="text-muted-foreground mt-0.5 line-clamp-2 text-xs whitespace-pre-line">
                          {t.description}
                        </div>
                      ) : null}
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        {t.assigned_to_client ? (
                          <ToneBadge tone="info" className="text-xs">
                            {staff
                              ? "Client owes"
                              : t.mine || !showContact
                                ? "Assigned to you"
                                : "Assigned to your team"}
                          </ToneBadge>
                        ) : null}
                        {showContact && t.contact_name ? (
                          <span className="text-muted-foreground text-xs">
                            {t.mine ? "You" : t.contact_name}
                          </span>
                        ) : null}
                      </span>
                    </TableCell>
                    {staff ? (
                      <TableCell className="text-muted-foreground hidden text-sm md:table-cell">
                        {t.account_name ?? "—"}
                      </TableCell>
                    ) : null}
                    <TableCell
                      className={cn(
                        "text-sm whitespace-nowrap tabular-nums",
                        overdue ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {t.due_date ? formatDate(t.due_date) : "—"}
                      {overdue ? (
                        <span className="sr-only"> (overdue)</span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <ToneBadge tone={t.status_tone} dot>
                        {t.status_label}
                      </ToneBadge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <PriorityBadge priority={t.priority} />
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-sm lg:table-cell">
                      {t.owner_name ?? "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="text-muted-foreground border-t px-4 py-2 text-xs">
            {tasks.data && tasks.data.total > rows.length
              ? `Showing ${rows.length} of ${tasks.data.total}. Search to narrow it down.`
              : `${rows.length} ${rows.length === 1 ? "task" : "tasks"}`}
          </div>
        </Card>
      )}
    </div>
  );
}
