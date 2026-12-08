"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  ListTodo,
  MoreHorizontal,
  Plus,
  Search,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Card, CardContent, CardHeader } from "@acme/ui/card";
import { Checkbox } from "@acme/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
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

import type { CrmRow } from "../../hooks/use-crm";
import { daysBetween, formatDate, str, todayIso } from "../../data/format";
import {
  messageOf,
  useCompleteTask,
  useLookupTitles,
  useMembers,
  usePicklists,
  useRecordList,
  useSaveRecord,
  useUserId,
  useWorkspaceStatus,
} from "../../hooks/use-crm";
import { recordHref } from "../../registry";
import { OwnerCell, PageHeader, ToneBadge } from "../components/primitives";
import { RecordFormDialog } from "../components/record-form";

type TaskView = "my_open" | "overdue" | "today" | "all";

const GROUPS = [
  { id: "overdue", label: "Overdue", tone: "text-destructive" },
  { id: "today", label: "Today" },
  { id: "week", label: "Next 7 days" },
  { id: "later", label: "Later" },
  { id: "none", label: "No due date" },
  { id: "done", label: "Completed" },
] as const;

function groupOf(t: CrmRow, today: string): (typeof GROUPS)[number]["id"] {
  if (t.is_closed) return "done";
  if (!t.activity_date) return "none";
  const d = daysBetween(today, str(t.activity_date));
  if (d < 0) return "overdue";
  if (d === 0) return "today";
  if (d <= 7) return "week";
  return "later";
}

const PRIORITY_TONE: Record<string, string> = {
  High: "destructive",
  Normal: "warning",
  Low: "neutral",
};

export function CrmTasksView() {
  const today = todayIso();
  const [view, setView] = useState<TaskView>("my_open");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<CrmRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(["done"]));
  const status = useWorkspaceStatus();
  const canWrite = status.data?.role !== "read_only";
  const state = {
    view,
    q,
    page: 1,
    pageSize: 500,
    filters: [],
    sort: { column: "activity_date", asc: true },
  };
  const list = useRecordList("task", state);
  const counts = {
    my_open: useRecordList("task", {
      ...state,
      view: "my_open",
      q: "",
      pageSize: 1,
    }).data?.count,
    overdue: useRecordList("task", {
      ...state,
      view: "overdue",
      q: "",
      pageSize: 1,
    }).data?.count,
    today: useRecordList("task", {
      ...state,
      view: "today",
      q: "",
      pageSize: 1,
    }).data?.count,
    all: useRecordList("task", { ...state, view: "all", q: "", pageSize: 1 })
      .data?.count,
  };
  const rows = useMemo(() => list.data?.rows ?? [], [list.data]);
  const members = useMembers();
  const picklists = usePicklists();
  const complete = useCompleteTask();
  const saveTask = useSaveRecord("task");
  const accounts = useLookupTitles(
    "account",
    rows.map((r) => r.account_id as string | null),
  );
  const opps = useLookupTitles(
    "opportunity",
    rows.map((r) => r.opportunity_id as string | null),
  );
  const contacts = useLookupTitles(
    "contact",
    rows.map((r) => r.contact_id as string | null),
  );
  const leads = useLookupTitles(
    "lead",
    rows.map((r) => r.lead_id as string | null),
  );

  const grouped = GROUPS.map((g) => ({
    ...g,
    rows: rows.filter((r) => groupOf(r, today) === g.id),
  })).filter((g) => g.rows.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={ListTodo}
        title="Tasks"
        actions={
          <>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={view}
              onValueChange={(v) => v && setView(v as TaskView)}
              aria-label="Task view"
            >
              {(
                [
                  ["my_open", "My Tasks"],
                  ["overdue", "Overdue"],
                  ["today", "Today"],
                  ["all", "All"],
                ] as const
              ).map(([id, label]) => (
                <ToggleGroupItem key={id} value={id} className="gap-1.5">
                  {label}
                  <span
                    className={cn(
                      "text-muted-foreground tabular-nums",
                      id === "overdue" && counts.overdue
                        ? "text-destructive"
                        : undefined,
                    )}
                  >
                    {counts[id] ?? ""}
                  </span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {canWrite ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus />
                New Task
              </Button>
            ) : null}
          </>
        }
      />
      <Card variant="framed">
        {canWrite ? (
          <CardHeader className="border-b">
            <QuickAdd />
          </CardHeader>
        ) : null}
        <CardHeader className="border-b">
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
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pl-4" />
                <TableHead>Subject</TableHead>
                <TableHead className="hidden md:table-cell">
                  Related To
                </TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead className="hidden sm:table-cell">Status</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead className="text-center whitespace-nowrap">
                  Assigned to Client
                </TableHead>
                <TableHead className="hidden lg:table-cell">
                  Assigned To
                </TableHead>
                <TableHead className="w-12 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isLoading
                ? [0, 1, 2, 3].map((i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={9} className="px-4">
                        <Skeleton className="h-6" />
                      </TableCell>
                    </TableRow>
                  ))
                : null}
              {grouped.map((g) => {
                const open = !collapsed.has(g.id);
                return [
                  <TableRow
                    key={`g-${g.id}`}
                    className="bg-muted/40 hover:bg-muted/40"
                  >
                    <TableCell colSpan={9} className="py-1.5 pl-4">
                      <button
                        type="button"
                        aria-expanded={open}
                        className={cn(
                          "flex items-center gap-1.5 text-xs font-semibold",
                          "tone" in g ? g.tone : "text-muted-foreground",
                        )}
                        onClick={() => {
                          const next = new Set(collapsed);
                          if (open) next.add(g.id);
                          else next.delete(g.id);
                          setCollapsed(next);
                        }}
                      >
                        {open ? (
                          <ChevronDown className="size-3.5" />
                        ) : (
                          <ChevronRight className="size-3.5" />
                        )}
                        {g.label}
                        <span className="text-muted-foreground font-normal">
                          {g.rows.length}
                        </span>
                      </button>
                    </TableCell>
                  </TableRow>,
                  ...(open
                    ? g.rows.map((t) => {
                        const st = picklists.find("task", "status", t.status);
                        const who = t.contact_id
                          ? contacts.get(str(t.contact_id))
                          : t.lead_id
                            ? leads.get(str(t.lead_id))
                            : null;
                        const what = t.opportunity_id
                          ? opps.get(str(t.opportunity_id))
                          : t.account_id
                            ? accounts.get(str(t.account_id))
                            : null;
                        return (
                          <TableRow key={t.id}>
                            <TableCell className="pl-4">
                              <Checkbox
                                checked={t.is_closed === true}
                                disabled={!canWrite}
                                aria-label={`Mark "${str(t.subject)}" done`}
                                onCheckedChange={(v) =>
                                  complete.mutate(
                                    { id: t.id, done: v === true },
                                    {
                                      onError: (e) => toast.error(messageOf(e)),
                                    },
                                  )
                                }
                              />
                            </TableCell>
                            <TableCell
                              className={cn(
                                "font-medium",
                                t.is_closed === true &&
                                  "text-muted-foreground line-through",
                              )}
                            >
                              <Link
                                href={recordHref("task", t.id)}
                                className="hover:underline"
                              >
                                {str(t.subject)}
                              </Link>
                            </TableCell>
                            <TableCell className="hidden md:table-cell">
                              <span className="flex flex-wrap gap-1.5">
                                {what ? (
                                  <span className="bg-muted rounded px-1.5 py-0.5 text-xs">
                                    {what}
                                  </span>
                                ) : null}
                                {who ? (
                                  <span className="bg-muted rounded px-1.5 py-0.5 text-xs">
                                    {who}
                                  </span>
                                ) : null}
                                {t.assigned_to_client !== true &&
                                t.visible_to_client === true ? (
                                  <ToneBadge tone="neutral" className="text-xs">
                                    Shared with client
                                  </ToneBadge>
                                ) : null}
                              </span>
                            </TableCell>
                            <TableCell
                              className={cn(
                                g.id === "overdue" && "text-destructive",
                              )}
                            >
                              {t.activity_date
                                ? formatDate(str(t.activity_date), true)
                                : "—"}
                            </TableCell>
                            <TableCell className="hidden sm:table-cell">
                              <ToneBadge tone={st?.tone} dot>
                                {str(t.status)}
                              </ToneBadge>
                            </TableCell>
                            <TableCell>
                              <ToneBadge
                                tone={
                                  PRIORITY_TONE[str(t.priority)] ?? "neutral"
                                }
                              >
                                {str(t.priority)}
                              </ToneBadge>
                            </TableCell>
                            <TableCell className="text-center">
                              <Checkbox
                                checked={t.assigned_to_client === true}
                                disabled={!canWrite || saveTask.isPending}
                                aria-label={`"${str(t.subject)}" is assigned to the client`}
                                onCheckedChange={(v) =>
                                  saveTask.mutate(
                                    {
                                      id: t.id,
                                      values: {
                                        assigned_to_client: v === true,
                                      },
                                    },
                                    {
                                      onError: (e) => toast.error(messageOf(e)),
                                    },
                                  )
                                }
                              />
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                              <OwnerCell
                                member={members.byId.get(str(t.owner_id))}
                                avatarOnly
                              />
                            </TableCell>
                            <TableCell className="pr-4 text-right">
                              {canWrite ? (
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="size-7"
                                      aria-label={`Actions for ${str(t.subject)}`}
                                    >
                                      <MoreHorizontal />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem
                                      onSelect={() => setEditing(t)}
                                    >
                                      Edit
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    : []),
                ];
              })}
              {!list.isLoading && rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="text-muted-foreground h-24 text-center"
                  >
                    {q
                      ? "No tasks match this search."
                      : "No tasks here. You're all caught up."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <RecordFormDialog
        object="task"
        open={creating}
        onOpenChange={setCreating}
      />
      {editing ? (
        <RecordFormDialog
          object="task"
          record={editing}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  );
}

/** One-line quick add: "Call Marcus tomorrow" → task due tomorrow. */
function QuickAdd() {
  const save = useSaveRecord("task");
  const userId = useUserId();
  const [text, setText] = useState("");
  const [due, setDue] = useState(todayIso());
  const [priority, setPriority] = useState("Normal");
  const submit = () => {
    const subject = text.trim();
    if (!subject) return;
    save.mutate(
      {
        values: {
          subject,
          activity_date: due || null,
          priority,
          status: "Not Started",
          owner_id: userId,
        },
      },
      {
        onSuccess: () => {
          setText("");
          toast.success("Task added.");
        },
        onError: (e) => toast.error(messageOf(e)),
      },
    );
  };
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Add a task… (press Enter to save)"
        aria-label="New task subject"
        className="h-8 min-w-56 flex-1"
      />
      <Input
        type="date"
        value={due}
        onChange={(e) => setDue(e.target.value)}
        aria-label="Due date"
        className="h-8 w-40"
      />
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={priority}
        onValueChange={(v) => v && setPriority(v)}
        aria-label="Priority"
      >
        <ToggleGroupItem value="High">High</ToggleGroupItem>
        <ToggleGroupItem value="Normal">Normal</ToggleGroupItem>
        <ToggleGroupItem value="Low">Low</ToggleGroupItem>
      </ToggleGroup>
      <Button type="submit" size="sm" disabled={!text.trim() || save.isPending}>
        Save
      </Button>
    </form>
  );
}
