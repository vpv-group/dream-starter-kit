"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ExternalLink,
  LifeBuoy,
  RotateCcw,
  User,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@acme/ui/toggle-group";

import { shortCaseNumber } from "../../format";
import {
  messageOf,
  useThread,
  useThreads,
  useThreadToCase,
  useUpdateThread,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { ConversationsLayout, ThreadPane } from "../components/conversations";
import { ErrorAlert, PageHeader } from "../components/primitives";
import { StaffTabs } from "./staff-shell";

/**
 * Messages for staff ("All workspaces"): every client conversation, newest
 * first, with internal notes, replies and "Make a case".
 */
export function PortalInbox({ selectedId }: { selectedId: string | null }) {
  // The filter lives in the URL (?status=closed) so reloads and links keep it.
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const status: "open" | "closed" =
    params.get("status") === "closed" ? "closed" : "open";
  const setStatus = (v: "open" | "closed") => {
    const next = new URLSearchParams(params.toString());
    if (v === "open") next.delete("status");
    else next.set("status", v);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };
  const threads = useThreads(status);
  const href = (id: string) =>
    `${PORTAL_PATHS.messages}/${id}${status === "closed" ? "?status=closed" : ""}`;
  return (
    <div className="flex flex-col gap-5">
      <StaffTabs />
      <PageHeader
        title="Messages"
        description="Conversations clients start in the portal or by email. Tickets are CRM cases."
      />
      {threads.isError ? (
        <ErrorAlert
          title="We couldn't load the conversations."
          error={threads.error}
          onRetry={() => void threads.refetch()}
        />
      ) : (
        <ConversationsLayout
          staff
          threads={threads.data ?? []}
          loading={threads.isLoading}
          selectedId={selectedId}
          hrefFor={href}
          listHeader={
            <div className="text-sm font-semibold">Conversations</div>
          }
          listFilters={
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={status}
              onValueChange={(v) => v && setStatus(v as "open" | "closed")}
              aria-label="Status"
            >
              <ToggleGroupItem value="open">Open</ToggleGroupItem>
              <ToggleGroupItem value="closed">Closed</ToggleGroupItem>
            </ToggleGroup>
          }
          renderPane={(id) => (
            <ThreadPane
              id={id}
              staff
              clientName={
                threads.data?.find((t) => t.id === id)?.contact_name ?? null
              }
              backHref={PORTAL_PATHS.messages}
              actions={<ThreadActions id={id} />}
            />
          )}
        />
      )}
    </div>
  );
}

function ThreadActions({ id }: { id: string }) {
  const thread = useThread(id);
  const toCase = useThreadToCase();
  const update = useUpdateThread();
  const t = thread.data;
  if (!t) return null;
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" asChild>
        <Link href={`/a/crm/contacts/${t.contact_id}`}>
          <User />
          <span className="max-lg:sr-only">Contact</span>
        </Link>
      </Button>
      {t.case_id ? (
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/a/crm/cases/${t.case_id}`}>
            <ExternalLink />
            <span className="max-lg:sr-only">Case</span>
          </Link>
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          disabled={toCase.isPending}
          onClick={() =>
            toCase.mutate(id, {
              onSuccess: (c) =>
                toast.success(
                  `Case ${shortCaseNumber(c.case_number)} created.`,
                ),
              onError: (e) => toast.error(messageOf(e)),
            })
          }
        >
          <LifeBuoy />
          <span className="max-lg:sr-only">Make a case</span>
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={update.isPending}
        onClick={() =>
          update.mutate(
            { id, status: t.status === "open" ? "closed" : "open" },
            { onError: (e) => toast.error(messageOf(e)) },
          )
        }
      >
        {t.status === "open" ? <CheckCircle2 /> : <RotateCcw />}
        {t.status === "open" ? "Close" : "Reopen"}
      </Button>
    </div>
  );
}
