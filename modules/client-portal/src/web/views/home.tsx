"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  Clock,
  LifeBuoy,
  MessageSquare,
  Plus,
  ReceiptText,
  Settings,
  ShieldCheck,
  Ticket,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Skeleton } from "@acme/ui/skeleton";

import type { PortalMe } from "../../types";
import { shortCaseNumber, timeAgo } from "../../format";
import {
  useCases,
  usePortalMe,
  useQuotes,
  useThreads,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { TicketStatusBadge } from "../components/badges";
import { NewTicketSheet } from "../components/new-ticket-sheet";
import { EmptyState, KpiTile, PageHeader } from "../components/primitives";
import { ADMIN_SETTINGS_HREF } from "../components/shell";
import { PortalProjectsCard } from "./projects";

/**
 * Overview (one-portal's dashboard, wired to real data): what needs the
 * client's attention, recent tickets, and quick actions. Staff ("All
 * workspaces") get the same page across every client.
 */
export function PortalHome() {
  const me = usePortalMe().data;
  // Counts come from the server's totals; the list shows the latest few.
  const open = useCases("open", "", 6);
  const waitingCases = useCases("waiting", "", 1);
  const threads = useThreads();
  const quotes = useQuotes();
  const [creating, setCreating] = useState(false);
  const staff = !!me?.is_staff;
  // Partners work the staff side but don't manage access or settings.
  const partner = !!me?.partner?.is_partner;
  const readOnly = !!me?.preview;
  if (!me || (!me.client && !staff)) return null;

  const rows = open.data?.rows ?? [];
  const waiting = waitingCases.data?.total;
  const unread = (threads.data ?? []).reduce((n, t) => n + t.unread, 0);
  const toReview = (quotes.data ?? []).filter(
    (q) => q.status === "sent",
  ).length;
  const client = me.client;
  const company = client?.accounts[0]?.name;

  return (
    <div className="flex flex-col gap-5">
      {client ? (
        <PageHeader
          title={`Welcome back${client.first_name ? `, ${client.first_name}` : ""}`}
          description={
            company
              ? `Support for ${company}${client.visibility === "account" ? " — you see your whole team's tickets" : ""}.`
              : "Track your requests and talk to our team."
          }
          actions={
            readOnly ? null : (
              <Button onClick={() => setCreating(true)}>
                <Plus />
                New ticket
              </Button>
            )
          }
        />
      ) : (
        <PageHeader
          title="Client portal"
          description="Every client's tickets, messages and quotes, across all workspaces."
          actions={
            partner ? null : (
              <Button variant="outline" asChild>
                <a href={ADMIN_SETTINGS_HREF}>
                  <Settings />
                  Portal settings
                </a>
              </Button>
            )
          }
        />
      )}
      {staff && !me.has_company_crm ? (
        <Card variant="framed">
          <CardContent className="text-sm">
            The portal needs the company CRM.{" "}
            <Link href="/a/crm" className="text-link hover:underline">
              Open the CRM
            </Link>{" "}
            once to create it; customers who sign up appear there as contacts.
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 lg:gap-6 xl:grid-cols-4">
        <KpiTile
          title="Open tickets"
          icon={Ticket}
          value={open.data?.total}
          footer="Being worked on"
          href={PORTAL_PATHS.tickets}
        />
        <KpiTile
          title={staff ? "Waiting on clients" : "Waiting on you"}
          icon={Clock}
          value={waiting}
          footer={
            staff
              ? "Clients owe a reply"
              : waiting
                ? "We need your reply"
                : "Nothing for you right now"
          }
          href={`${PORTAL_PATHS.tickets}?filter=waiting`}
        />
        {me.features.messaging ? (
          <KpiTile
            title="Unread messages"
            icon={MessageSquare}
            value={threads.isLoading ? undefined : unread}
            footer={staff ? "From clients" : "From our team"}
            href={PORTAL_PATHS.messages}
          />
        ) : null}
        {me.features.quotes ? (
          <KpiTile
            title={staff ? "Quotes out" : "Quotes to review"}
            icon={ReceiptText}
            value={quotes.isLoading ? undefined : toReview}
            footer={
              staff ? "Sent, awaiting the client" : "Awaiting your decision"
            }
            href={PORTAL_PATHS.quotes}
          />
        ) : null}
      </div>

      {/* Projects ≥ 0.2: the client's open tasks (renders nothing without it). */}
      {staff ? null : <PortalProjectsCard />}

      <div className="grid gap-4 lg:gap-6 xl:grid-cols-3">
        <Card variant="framed" className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Recent tickets</CardTitle>
            <CardAction>
              <Button variant="link" size="sm" className="h-auto p-0" asChild>
                <Link href={PORTAL_PATHS.tickets}>View all</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="py-1">
            {open.isLoading ? (
              <div className="space-y-2 py-2">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            ) : rows.length === 0 ? (
              <EmptyState
                icon={LifeBuoy}
                title="No open tickets"
                description={
                  staff
                    ? "Clients' tickets appear here as they open them."
                    : "When you need help, open a ticket and we'll get back to you."
                }
              >
                {staff || readOnly ? null : (
                  <Button variant="outline" onClick={() => setCreating(true)}>
                    <Plus />
                    New ticket
                  </Button>
                )}
              </EmptyState>
            ) : (
              <ul className="divide-y">
                {rows.slice(0, 6).map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`${PORTAL_PATHS.tickets}/${c.id}`}
                      className="hover:bg-muted/50 -mx-2 flex items-center gap-3 rounded-md px-2 py-3"
                    >
                      <span className="text-muted-foreground w-14 shrink-0 font-mono text-xs">
                        {shortCaseNumber(c.case_number)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {c.subject}
                        </span>
                        <span className="text-muted-foreground block text-xs">
                          Updated {timeAgo(c.last_activity_at)}
                          {staff && c.account_name
                            ? ` · ${c.account_name}`
                            : !c.mine && c.contact_name
                              ? ` · ${c.contact_name}`
                              : ""}
                        </span>
                      </span>
                      <TicketStatusBadge status={c.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <QuickActions
          me={me}
          staff={staff}
          partner={partner}
          onNewTicket={() => setCreating(true)}
        />
      </div>

      {staff ? null : (
        <NewTicketSheet me={me} open={creating} onOpenChange={setCreating} />
      )}
    </div>
  );
}

function QuickActions({
  me,
  staff,
  partner,
  onNewTicket,
}: {
  me: PortalMe;
  staff: boolean;
  partner: boolean;
  onNewTicket: () => void;
}) {
  const items = staff
    ? [
        !partner && {
          key: "access",
          icon: ShieldCheck,
          label: "Portal access",
          href: PORTAL_PATHS.access,
        },
        me.features.quotes && {
          key: "quote",
          icon: ReceiptText,
          label: "New quote",
          href: `${PORTAL_PATHS.staffQuotes}/new`,
        },
        me.features.messaging && {
          key: "messages",
          icon: MessageSquare,
          label: "Client messages",
          href: PORTAL_PATHS.messages,
        },
        me.features.forms && {
          key: "forms",
          icon: ClipboardList,
          label: "Request forms",
          href: PORTAL_PATHS.forms,
        },
      ]
    : [
        !me.preview && {
          key: "ticket",
          icon: Ticket,
          label: "Open a ticket",
          onClick: onNewTicket,
        },
        me.features.messaging && {
          key: "message",
          icon: MessageSquare,
          label: "Message our team",
          href: `${PORTAL_PATHS.messages}?new=1`,
        },
        me.features.forms && {
          key: "forms",
          icon: ClipboardList,
          label: "Make a request",
          href: PORTAL_PATHS.forms,
        },
        me.features.quotes && {
          key: "quotes",
          icon: ReceiptText,
          label: "Review quotes",
          href: PORTAL_PATHS.quotes,
        },
      ];
  const actions = items.filter(Boolean) as {
    key: string;
    icon: typeof Ticket;
    label: string;
    href?: string;
    onClick?: () => void;
  }[];
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>Quick actions</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {actions.map((i) =>
          i.href ? (
            <Button
              key={i.key}
              variant="outline"
              className="justify-start"
              asChild
            >
              <Link href={i.href}>
                <i.icon />
                <span className="flex-1 text-left">{i.label}</span>
                <ArrowRight className="text-muted-foreground" />
              </Link>
            </Button>
          ) : (
            <Button
              key={i.key}
              variant="outline"
              className="justify-start"
              onClick={i.onClick}
            >
              <i.icon />
              <span className="flex-1 text-left">{i.label}</span>
              <ArrowRight className="text-muted-foreground" />
            </Button>
          ),
        )}
      </CardContent>
    </Card>
  );
}
