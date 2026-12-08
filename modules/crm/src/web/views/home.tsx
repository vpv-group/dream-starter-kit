"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  CircleDollarSign,
  Database,
  Info,
  Plus,
  Target,
  UserPlus,
  Users,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Checkbox } from "@acme/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { Skeleton } from "@acme/ui/skeleton";
import { StatusDot, toneFillClass } from "@acme/ui/status-dot";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@acme/ui/tooltip";

import type { DashboardData } from "../../hooks/use-crm";
import {
  daysBetween,
  formatCurrency,
  formatDate,
  greeting,
  percentChange,
  relativeDay,
  str,
  todayIso,
} from "../../data/format";
import {
  memberName,
  messageOf,
  useCompleteTask,
  useDashboard,
  useLoadSampleData,
  useMembers,
  useMyTasks,
  usePicklists,
  useRecordList,
  useUserId,
  useWorkspace,
  useWorkspaceStatus,
} from "../../hooks/use-crm";
import { listHref, recordHref } from "../../registry";
import {
  asTone,
  EmptyState,
  ErrorAlert,
  IconChip,
  KpiTile,
  OwnerCell,
  PageHeader,
  ToneBadge,
} from "../components/primitives";
import { RecordFormDialog } from "../components/record-form";

type RangeKey = "this_month" | "last_month" | "this_quarter" | "this_year";

function rangeFor(
  key: RangeKey,
  today = new Date(),
): { from: string; to: string; label: string } {
  const y = today.getFullYear();
  const m = today.getMonth();
  const iso = (d: Date) =>
    `${d.getFullYear()}-${str(d.getMonth() + 1).padStart(2, "0")}-${str(d.getDate()).padStart(2, "0")}`;
  switch (key) {
    case "last_month":
      return {
        from: iso(new Date(y, m - 1, 1)),
        to: iso(new Date(y, m, 0)),
        label: "Last month",
      };
    case "this_quarter": {
      const q = Math.floor(m / 3) * 3;
      return {
        from: iso(new Date(y, q, 1)),
        to: iso(new Date(y, q + 3, 0)),
        label: "This quarter",
      };
    }
    case "this_year":
      return {
        from: iso(new Date(y, 0, 1)),
        to: iso(new Date(y, 11, 31)),
        label: "This year",
      };
    default:
      return {
        from: iso(new Date(y, m, 1)),
        to: iso(new Date(y, m + 1, 0)),
        label: "This month",
      };
  }
}

export function CrmHome() {
  const router = useRouter();
  const userId = useUserId();
  const members = useMembers();
  const workspace = useWorkspace();
  const status = useWorkspaceStatus();
  const [rangeKey, setRangeKey] = useState<RangeKey>("this_month");
  const range = useMemo(() => rangeFor(rangeKey), [rangeKey]);
  const dash = useDashboard(range);
  const currency = workspace.data?.currency_iso_code ?? "USD";
  const me = userId ? members.byId.get(userId) : undefined;
  const first = memberName(me).split(" ")[0];
  const d = dash.data;
  const empty =
    !!d &&
    d.pipeline.every((p) => p.deals === 0) &&
    d.leads_by_source.length === 0 &&
    d.customers.value === 0;
  const loadSample = useLoadSampleData();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`${greeting()}${first && first !== "Unknown" ? `, ${first}` : ""}`}
        description={
          d ? (
            <>
              <span
                className={d.tasks.overdue > 0 ? "text-destructive" : undefined}
              >
                {d.tasks.overdue} {d.tasks.overdue === 1 ? "task" : "tasks"}{" "}
                overdue
              </span>
              {` · ${d.tasks.today} due today · ${d.closing_this_week} ${d.closing_this_week === 1 ? "opportunity closes" : "opportunities close"} this week`}
            </>
          ) : (
            <Skeleton className="h-4 w-64" />
          )
        }
        actions={
          <Select
            value={rangeKey}
            onValueChange={(v) => setRangeKey(v as RangeKey)}
          >
            <SelectTrigger
              size="sm"
              className="w-auto gap-2"
              aria-label="Date range"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {(
                [
                  "this_month",
                  "last_month",
                  "this_quarter",
                  "this_year",
                ] as const
              ).map((k) => (
                <SelectItem key={k} value={k}>
                  {rangeFor(k).label} · {formatDate(rangeFor(k).from, true)} –{" "}
                  {formatDate(rangeFor(k).to)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      {dash.isError ? (
        <ErrorAlert
          title="We couldn't load the dashboard."
          error={dash.error}
          onRetry={() => void dash.refetch()}
        />
      ) : null}

      {empty && status.data?.role === "admin" ? (
        <Card variant="framed">
          <CardContent>
            <EmptyState
              icon={Database}
              title="Your CRM is empty"
              description="Add records by hand, import a CSV from Salesforce or HubSpot, or try the CRM with sample data. Sign-ups to your product appear here automatically."
            >
              <Button asChild>
                <Link href="/a/crm/leads?new=1">
                  <Plus />
                  New Lead
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/a/crm/import">Import</Link>
              </Button>
              <Button
                variant="ghost"
                disabled={loadSample.isPending}
                onClick={() =>
                  loadSample.mutate(undefined, {
                    onSuccess: () =>
                      toast.success(
                        "Sample data loaded. Remove it any time in Settings.",
                      ),
                    onError: (e) => toast.error(messageOf(e)),
                  })
                }
              >
                <Database />
                Load sample data
              </Button>
            </EmptyState>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {d ? (
          <>
            <QuarterTile d={d} currency={currency} />
            <KpiTile
              title="Customers"
              icon={Users}
              value={d.customers.value.toLocaleString()}
              delta={percentChange(d.customers.value, d.customers.previous)}
              onClick={() =>
                router.push(`${listHref("account")}?view=customers`)
              }
            />
            <KpiTile
              title="New sign-ups"
              icon={UserPlus}
              value={d.signups.value.toLocaleString()}
              delta={percentChange(d.signups.value, d.signups.previous)}
              onClick={() =>
                router.push(`${listHref("contact")}?view=signed_up`)
              }
            />
            <KpiTile
              title="Open deals"
              icon={Briefcase}
              value={d.open_deals.value.toLocaleString()}
              delta={percentChange(d.open_deals.value, d.open_deals.previous)}
              onClick={() =>
                router.push(`${listHref("opportunity")}?view=open`)
              }
            />
            <KpiTile
              title="Revenue won"
              icon={CircleDollarSign}
              value={formatCurrency(d.revenue_won.value, currency)}
              delta={percentChange(d.revenue_won.value, d.revenue_won.previous)}
              onClick={() => router.push(`${listHref("opportunity")}?view=won`)}
            />
          </>
        ) : (
          [0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))
        )}
      </div>

      <div className="grid gap-4 lg:gap-6 xl:grid-cols-3">
        <PipelineCard d={d} currency={currency} loading={dash.isLoading} />
        <LeadsBySourceCard d={d} loading={dash.isLoading} label={range.label} />
      </div>

      <div className="grid gap-4 lg:gap-6 xl:grid-cols-3">
        <RecentLeadsCard />
        <MyTasksCard />
      </div>
    </div>
  );
}

function QuarterTile({ d, currency }: { d: DashboardData; currency: string }) {
  const target = Number(d.quarter.target ?? 0);
  const won = Number(d.quarter.won);
  const pct = target > 0 ? Math.min(100, Math.round((won / target) * 100)) : 0;
  const left = Math.max(0, daysBetween(todayIso(), d.quarter.end));
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <Card variant="framed" className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5">
          Quarter target
          <Tooltip>
            <TooltipTrigger asChild>
              <Info
                className="text-muted-foreground size-3.5"
                aria-label="About this metric"
              />
            </TooltipTrigger>
            <TooltipContent>
              Closed Won this fiscal quarter against the target set in Settings.
            </TooltipContent>
          </Tooltip>
        </CardTitle>
        <CardAction>
          <IconChip icon={Target} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex items-center gap-4">
        <svg
          viewBox="0 0 64 64"
          className="size-16 shrink-0 -rotate-90"
          role="img"
          aria-label={`${pct}% of target`}
        >
          <circle
            cx="32"
            cy="32"
            r={r}
            className="stroke-muted"
            strokeWidth="7"
            fill="none"
          />
          <circle
            cx="32"
            cy="32"
            r={r}
            className="stroke-success"
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c - (c * pct) / 100}
          />
          <text
            x="32"
            y="36"
            textAnchor="middle"
            className="fill-foreground rotate-90 text-[13px] font-semibold"
            style={{ transformOrigin: "32px 32px" }}
          >
            {target > 0 ? `${pct}%` : "—"}
          </text>
        </svg>
        <div className="min-w-0">
          <div className="text-xl font-semibold tabular-nums">
            {formatCurrency(won, currency)}
          </div>
          <div className="text-muted-foreground text-xs">
            {target > 0
              ? `of ${formatCurrency(target, currency)} · `
              : "No target set · "}
            {left} days left
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function PipelineCard({
  d,
  currency,
  loading,
}: {
  d: DashboardData | null | undefined;
  currency: string;
  loading: boolean;
}) {
  const [metric, setMetric] = useState<"amount" | "deals">("amount");
  const rows = d?.pipeline ?? [];
  const total = rows.reduce((s, r) => s + Number(r[metric]), 0);
  const max = Math.max(1, ...rows.map((r) => Number(r[metric])));
  const open = rows.filter((r) => !r.is_closed);
  return (
    <Card variant="framed" className="xl:col-span-2">
      <CardHeader>
        <CardTitle>Pipeline by stage</CardTitle>
        <CardAction>
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={metric}
            onValueChange={(v) => v && setMetric(v as "amount" | "deals")}
          >
            <ToggleGroupItem value="amount">Amount</ToggleGroupItem>
            <ToggleGroupItem value="deals">Count</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="space-y-3 p-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-6" />
            ))}
          </div>
        ) : (
          <>
            <div className="flex gap-0.5 px-4 pt-4">
              {total > 0 ? (
                rows.map((r) =>
                  Number(r[metric]) > 0 ? (
                    <div
                      key={r.stage}
                      className={cn(
                        "h-3 rounded-sm",
                        toneFillClass(asTone(r.tone)),
                      )}
                      style={{ width: `${(Number(r[metric]) / total) * 100}%` }}
                      title={`${r.label}: ${metric === "amount" ? formatCurrency(r.amount, currency) : r.deals}`}
                    />
                  ) : null,
                )
              ) : (
                <div className="bg-muted h-3 w-full rounded-sm" />
              )}
            </div>
            <Table className="mt-3">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Stage</TableHead>
                  <TableHead className="text-right">Deals</TableHead>
                  <TableHead className="hidden w-[40%] md:table-cell">
                    Share
                  </TableHead>
                  <TableHead className="pr-4 text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.stage}>
                    <TableCell className="pl-4">
                      <Link
                        href={`${listHref("opportunity")}?view=all&f=stage_name.eq.${encodeURIComponent(r.stage)}`}
                        className="hover:underline"
                      >
                        <ToneBadge tone={r.tone} dot>
                          {r.label}
                        </ToneBadge>
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.deals}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="bg-muted h-1.5 rounded-full">
                        <div
                          className={cn(
                            "h-1.5 rounded-full",
                            toneFillClass(asTone(r.tone)),
                          )}
                          style={{
                            width: `${(Number(r[metric]) / max) * 100}%`,
                          }}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="pr-4 text-right font-medium tabular-nums">
                      {formatCurrency(r.amount, currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </CardContent>
      <CardFooter className="justify-between text-xs">
        <span className="text-muted-foreground">
          Open pipeline{" "}
          {formatCurrency(
            open.reduce((s, r) => s + Number(r.amount), 0),
            currency,
          )}{" "}
          · Expected revenue{" "}
          {formatCurrency(
            open.reduce((s, r) => s + Number(r.expected), 0),
            currency,
          )}
        </span>
        <Button variant="link" size="sm" className="h-auto p-0" asChild>
          <Link href={`${listHref("opportunity")}?view=open&layout=board`}>
            Open board <ArrowRight />
          </Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

const DONUT_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

function LeadsBySourceCard({
  d,
  loading,
  label,
}: {
  d: DashboardData | null | undefined;
  loading: boolean;
  label: string;
}) {
  const all = [...(d?.leads_by_source ?? [])].sort((a, b) => b.n - a.n);
  const top = all.slice(0, 4);
  const rest = all.slice(4).reduce((s, r) => s + Number(r.n), 0);
  const slices = rest > 0 ? [...top, { source: "All others", n: rest }] : top;
  const total = slices.reduce((s, r) => s + Number(r.n), 0);
  const r = 40;
  const c = 2 * Math.PI * r;
  const arcs = slices.map((s, i) => {
    const len = total > 0 ? (Number(s.n) / total) * c : 0;
    const start = slices
      .slice(0, i)
      .reduce((t, x) => t + (total > 0 ? (Number(x.n) / total) * c : 0), 0);
    return { ...s, len, start };
  });
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>Leads by source</CardTitle>
        <CardAction>
          <Badge variant="outline">{label}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4">
        {loading ? (
          <Skeleton className="size-40 rounded-full" />
        ) : (
          <svg
            viewBox="0 0 100 100"
            className="size-40 -rotate-90"
            role="img"
            aria-label={`${total} leads`}
          >
            <circle
              cx="50"
              cy="50"
              r={r}
              className="stroke-muted"
              strokeWidth="14"
              fill="none"
            />
            {arcs.map((s, i) => (
              <circle
                key={s.source}
                cx="50"
                cy="50"
                r={r}
                fill="none"
                strokeWidth="14"
                stroke={DONUT_COLORS[i % DONUT_COLORS.length]}
                strokeDasharray={`${Math.max(0, s.len - 1)} ${c}`}
                strokeDashoffset={-s.start}
              />
            ))}
            <text
              x="50"
              y="50"
              textAnchor="middle"
              className="fill-foreground rotate-90 text-[16px] font-semibold"
              style={{ transformOrigin: "50px 50px" }}
            >
              {total}
            </text>
            <text
              x="50"
              y="62"
              textAnchor="middle"
              className="fill-muted-foreground rotate-90 text-[7px]"
              style={{ transformOrigin: "50px 50px" }}
            >
              Leads
            </text>
          </svg>
        )}
        <ul className="grid w-full grid-cols-2 gap-x-6 gap-y-2 text-sm">
          {slices.map((s, i) => (
            <li key={s.source} className="flex items-center gap-2">
              <span
                className="size-2 rounded-full"
                style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }}
                aria-hidden
              />
              <span className="flex-1 truncate">{s.source}</span>
              <span className="text-muted-foreground tabular-nums">{s.n}</span>
            </li>
          ))}
          {slices.length === 0 && !loading ? (
            <li className="text-muted-foreground col-span-2 text-center">
              No leads in this period.
            </li>
          ) : null}
        </ul>
      </CardContent>
    </Card>
  );
}

function RecentLeadsCard() {
  const members = useMembers();
  const picklists = usePicklists();
  const list = useRecordList("lead", {
    view: "open",
    q: "",
    sort: { column: "created_at", asc: false },
    page: 1,
    pageSize: 5,
    filters: [],
  });
  return (
    <Card variant="framed" className="xl:col-span-2">
      <CardHeader>
        <CardTitle>Recent leads</CardTitle>
        <CardAction>
          <Button variant="outline" size="sm" asChild>
            <Link href={listHref("lead")}>View all</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Name</TableHead>
              <TableHead>Company</TableHead>
              <TableHead className="hidden lg:table-cell">
                Lead Source
              </TableHead>
              <TableHead>Lead Status</TableHead>
              <TableHead className="hidden md:table-cell">Lead Owner</TableHead>
              <TableHead className="pr-4 text-right">Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading
              ? [0, 1, 2].map((i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={6} className="px-4">
                      <Skeleton className="h-5" />
                    </TableCell>
                  </TableRow>
                ))
              : null}
            {(list.data?.rows ?? []).map((l) => {
              const st = picklists.find("lead", "status", l.status);
              return (
                <TableRow key={l.id}>
                  <TableCell className="pl-4 font-medium">
                    <Link
                      href={recordHref("lead", l.id)}
                      className="hover:underline"
                    >
                      {str(l.name)}
                    </Link>
                  </TableCell>
                  <TableCell>{str(l.company, "")}</TableCell>
                  <TableCell className="text-muted-foreground hidden lg:table-cell">
                    {str(l.lead_source, "—")}
                  </TableCell>
                  <TableCell>
                    <ToneBadge tone={st?.tone}>
                      {st?.label ?? str(l.status)}
                    </ToneBadge>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <OwnerCell member={members.byId.get(str(l.owner_id))} />
                  </TableCell>
                  <TableCell className="text-muted-foreground pr-4 text-right">
                    {formatDate(str(l.created_at), true)}
                  </TableCell>
                </TableRow>
              );
            })}
            {list.data?.rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-muted-foreground h-24 text-center"
                >
                  No open leads.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

const PRIORITY_TONE: Record<string, string> = {
  High: "destructive",
  Normal: "warning",
  Low: "neutral",
};

function MyTasksCard() {
  const tasks = useMyTasks(5);
  const complete = useCompleteTask();
  const [creating, setCreating] = useState(false);
  const today = todayIso();
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>My tasks</CardTitle>
        <CardAction>
          <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
            <Plus />
            New Task
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {tasks.isLoading
          ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)
          : null}
        {(tasks.data ?? []).map((t) => {
          const overdue =
            !t.is_closed && !!t.activity_date && t.activity_date < today;
          return (
            <div
              key={t.id}
              className={cn(
                "flex items-start gap-3 rounded-md border p-3",
                t.is_closed && "bg-muted/50",
              )}
            >
              <Checkbox
                className="mt-0.5"
                checked={t.is_closed}
                aria-label={`Mark "${t.subject}" ${t.is_closed ? "not done" : "done"}`}
                onCheckedChange={(v) =>
                  complete.mutate({ id: t.id, done: v === true })
                }
              />
              <div className="min-w-0 flex-1">
                <Link
                  href={recordHref("task", t.id)}
                  className={cn(
                    "block truncate text-sm font-medium hover:underline",
                    t.is_closed && "text-muted-foreground line-through",
                  )}
                >
                  {t.subject}
                </Link>
                <div
                  className={cn(
                    "text-xs",
                    overdue ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {t.is_closed
                    ? `Completed ${formatDate(t.completed_date_time, true)}`
                    : t.activity_date
                      ? `Due ${relativeDay(t.activity_date, today).toLowerCase()}`
                      : "No due date"}
                </div>
              </div>
              <ToneBadge tone={PRIORITY_TONE[t.priority] ?? "neutral"}>
                {t.priority}
              </ToneBadge>
            </div>
          );
        })}
        {tasks.data?.length === 0 ? (
          <p className="text-muted-foreground py-6 text-center text-sm">
            <StatusDot tone="success" className="mr-2" />
            You&apos;re all caught up.
          </p>
        ) : null}
      </CardContent>
      <CardFooter>
        <Button variant="link" size="sm" className="h-auto p-0" asChild>
          <Link href={listHref("task")}>
            All my tasks <ArrowRight />
          </Link>
        </Button>
      </CardFooter>
      <RecordFormDialog
        object="task"
        open={creating}
        onOpenChange={setCreating}
      />
    </Card>
  );
}
