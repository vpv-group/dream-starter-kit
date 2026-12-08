"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { KanbanSquare, LifeBuoy, Plus, Search, Table2 } from "lucide-react";

import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import { Card, CardContent } from "@acme/ui/card";
import { Input } from "@acme/ui/input";
import { Skeleton } from "@acme/ui/skeleton";
import { StatusDot } from "@acme/ui/status-dot";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@acme/ui/toggle-group";

import type { CaseFilter, PortalCase, StatusView } from "../../types";
import { shortCaseNumber, timeAgo } from "../../format";
import { useCases, usePortalMe } from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import {
  LabelBadges,
  PriorityBadge,
  TicketStatusBadge,
} from "../components/badges";
import { NewTicketSheet } from "../components/new-ticket-sheet";
import {
  asTone,
  EmptyState,
  ErrorAlert,
  PageHeader,
} from "../components/primitives";

const FILTERS: { value: CaseFilter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "waiting", label: "Waiting on you" },
  { value: "closed", label: "Closed" },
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

/**
 * Tickets: a list view (DESIGN-SYSTEM §4.3) with filters, search and a
 * read-only board by status (ported from one-portal's tickets table and
 * kanban). `?create=true` opens the new-ticket sheet, as in one-portal.
 * Staff ("All workspaces", 014) see every portal client's tickets, with the
 * client's name; they open new cases in the CRM.
 */
export function PortalTickets() {
  const me = usePortalMe().data;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filter: CaseFilter =
    FILTERS.find((f) => f.value === params.get("filter"))?.value ?? "open";
  const layout = params.get("layout") === "board" ? "board" : "table";
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const cases = useCases(filter, query, 100);
  const creating = params.get("create") === "true";

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`);
  };

  const staff = !!me?.is_staff;
  // Member preview / staff client view: read-only (011, 013).
  const readOnly = !!me?.preview;
  if (!me || (!me.client && !staff)) return null;
  const rows = cases.data?.rows ?? [];
  const showRequester = staff || me.client?.visibility === "account";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Tickets"
        description={
          staff
            ? "Every client's tickets, across all workspaces."
            : "Everything you've asked us for, and where it stands."
        }
        actions={
          staff || readOnly ? null : (
            <Button onClick={() => setParam("create", "true")}>
              <Plus />
              New ticket
            </Button>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={filter}
          onValueChange={(v) =>
            v && setParam("filter", v === "open" ? null : v)
          }
          aria-label="Filter tickets"
        >
          {FILTERS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value}>
              {staff && f.value === "waiting" ? "Waiting on client" : f.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tickets…"
            aria-label="Search tickets"
            className="h-8 w-56 pl-8"
          />
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={layout}
          onValueChange={(v) =>
            v && setParam("layout", v === "board" ? "board" : null)
          }
          aria-label="Layout"
          className="ml-auto"
        >
          <ToggleGroupItem value="table" aria-label="Table">
            <Table2 />
            <span className="hidden sm:inline">List</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="board" aria-label="Board">
            <KanbanSquare />
            <span className="hidden sm:inline">Board</span>
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {cases.isError ? (
        <ErrorAlert
          title="We couldn't load your tickets."
          error={cases.error}
          onRetry={() => void cases.refetch()}
        />
      ) : cases.isLoading ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : rows.length === 0 ? (
        <Card variant="framed">
          <CardContent>
            <EmptyState
              icon={LifeBuoy}
              title={query ? "No tickets match" : "No tickets here"}
              description={
                query
                  ? "Try another search, or look in All."
                  : staff
                    ? "Clients' tickets appear here as they open them."
                    : filter === "waiting"
                      ? "Nothing is waiting on you."
                      : filter === "closed"
                        ? "Tickets you or our team close appear here."
                        : "When you need help, open a ticket and we'll get back to you."
              }
            >
              {staff || readOnly || filter === "closed" ? null : (
                <Button
                  variant="outline"
                  onClick={() => setParam("create", "true")}
                >
                  <Plus />
                  New ticket
                </Button>
              )}
            </EmptyState>
          </CardContent>
        </Card>
      ) : layout === "board" ? (
        <TicketsBoard rows={rows} statuses={me.statuses} />
      ) : (
        <Card variant="framed" className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="hidden w-20 sm:table-cell">
                  Ticket
                </TableHead>
                <TableHead className="w-full">Subject</TableHead>
                {staff ? (
                  <TableHead className="hidden md:table-cell">Client</TableHead>
                ) : null}
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Priority</TableHead>
                {showRequester ? (
                  <TableHead className="hidden lg:table-cell">
                    Requested by
                  </TableHead>
                ) : null}
                <TableHead className="hidden text-right sm:table-cell">
                  Updated
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow
                  key={c.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`${PORTAL_PATHS.tickets}/${c.id}`)}
                >
                  <TableCell className="text-muted-foreground hidden font-mono text-xs sm:table-cell">
                    {shortCaseNumber(c.case_number)}
                  </TableCell>
                  <TableCell className="max-w-0 min-w-40">
                    <Link
                      href={`${PORTAL_PATHS.tickets}/${c.id}`}
                      className="block truncate font-medium hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {c.subject}
                    </Link>
                    <span className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="text-muted-foreground font-mono text-xs sm:hidden">
                        {shortCaseNumber(c.case_number)} ·{" "}
                        {timeAgo(c.last_activity_at)}
                      </span>
                      {c.type ? (
                        <span className="text-muted-foreground text-xs">
                          {c.type}
                        </span>
                      ) : null}
                      <LabelBadges labels={c.labels} options={me.labels} />
                    </span>
                  </TableCell>
                  {staff ? (
                    <TableCell className="text-muted-foreground hidden text-sm md:table-cell">
                      {c.account_name ?? "—"}
                    </TableCell>
                  ) : null}
                  <TableCell>
                    <TicketStatusBadge status={c.status} />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <PriorityBadge priority={c.priority} />
                  </TableCell>
                  {showRequester ? (
                    <TableCell className="text-muted-foreground hidden text-sm lg:table-cell">
                      {c.mine ? "You" : (c.contact_name ?? "—")}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-muted-foreground hidden text-right text-sm tabular-nums sm:table-cell">
                    {timeAgo(c.last_activity_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="text-muted-foreground border-t px-4 py-2 text-xs">
            {cases.data && cases.data.total > rows.length
              ? `Showing ${rows.length} of ${cases.data.total}. Search to narrow it down.`
              : `${rows.length} ${rows.length === 1 ? "ticket" : "tickets"}`}
          </div>
        </Card>
      )}

      {staff || readOnly ? null : (
        <NewTicketSheet
          me={me}
          open={creating}
          onOpenChange={(o) => setParam("create", o ? "true" : null)}
        />
      )}
    </div>
  );
}

/** Read-only board by client-facing status (one-portal's kanban). */
function TicketsBoard({
  rows,
  statuses,
}: {
  rows: PortalCase[];
  statuses: StatusView[];
}) {
  const columns = useMemo(() => {
    // Columns follow the site's status order (Settings → Tickets), not the
    // order tickets happen to come in, so they don't reshuffle on updates.
    const byLabel = new Map<string, { tone: string; items: PortalCase[] }>();
    for (const st of statuses)
      if (!byLabel.has(st.label))
        byLabel.set(st.label, { tone: st.tone, items: [] });
    for (const r of rows) {
      const col = byLabel.get(r.status.label) ?? {
        tone: r.status.tone,
        items: [],
      };
      col.items.push(r);
      byLabel.set(r.status.label, col);
    }
    return [...byLabel.entries()].filter(([, col]) => col.items.length);
  }, [rows, statuses]);
  return (
    <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4 lg:-mx-6 lg:px-6">
      {columns.map(([label, col]) => (
        <section
          key={label}
          aria-label={label}
          className="bg-muted/40 ring-foreground/10 flex w-[85vw] shrink-0 snap-start flex-col gap-3 self-start rounded-xl p-3 ring-1 sm:w-[300px]"
        >
          <div className="flex items-center gap-2 px-1">
            <StatusDot tone={asTone(col.tone)} />
            <span className="text-sm font-semibold">{label}</span>
            <Badge variant="outline" className="h-5 rounded-full px-1.5">
              {col.items.length}
            </Badge>
          </div>
          {col.items.map((c) => (
            <Link
              key={c.id}
              href={`${PORTAL_PATHS.tickets}/${c.id}`}
              className="bg-card ring-foreground/5 hover:ring-foreground/20 block rounded-lg p-3 text-sm shadow-2xs ring-1 transition"
            >
              <div className="font-semibold">{c.subject}</div>
              <div className="mt-2 flex items-center gap-2">
                <PriorityBadge priority={c.priority} showIcon={false} />
                {c.reply_count ? (
                  <span className="text-muted-foreground text-xs">
                    {c.reply_count} {c.reply_count === 1 ? "reply" : "replies"}
                  </span>
                ) : null}
              </div>
              <div className="text-muted-foreground mt-2 flex items-center justify-between text-xs">
                <span className="font-mono">
                  {shortCaseNumber(c.case_number)}
                </span>
                <span>{timeAgo(c.last_activity_at)}</span>
              </div>
            </Link>
          ))}
        </section>
      ))}
    </div>
  );
}
