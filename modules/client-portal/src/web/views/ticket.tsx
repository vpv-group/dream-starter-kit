"use client";

import { useMemo, useRef } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Hourglass,
  Mail,
  Paperclip,
  RotateCcw,
  User,
  UserRound,
} from "lucide-react";

import { Alert, AlertTitle } from "@acme/ui/alert";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Skeleton } from "@acme/ui/skeleton";
import { toast } from "@acme/ui/toast";

import type { TimelineEntry } from "../components/timeline";
import { formatDateTime, shortCaseNumber, timeAgo } from "../../format";
import {
  messageOf,
  useAddCaseComment,
  useCase,
  usePortalMe,
  useSetCaseOpen,
  useStaffReply,
  useStaffSetCaseOpen,
  useUploadAttachment,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { attachmentProblem } from "../../validators/portal";
import { AttachmentList } from "../components/attachments";
import {
  LabelBadges,
  PriorityBadge,
  TicketStatusBadge,
} from "../components/badges";
import { Composer } from "../components/composer";
import { ConfirmAction, ErrorAlert } from "../components/primitives";
import { TextWithLinks } from "../components/text-with-links";
import { Timeline } from "../components/timeline";

/**
 * A ticket (ported from one-portal's ticket detail: header, activity,
 * sidebar, composer). Clients see only replies staff marked "Visible to
 * client"; staff ("All workspaces", 014) also see and add internal notes.
 */
export function PortalTicket({ id }: { id: string }) {
  const me = usePortalMe().data;
  const staff = !!me?.is_staff;
  // Member preview / staff client view: the page is read-only (011, 013).
  const readOnly = !!me?.preview;
  const ticket = useCase(id);
  const clientReply = useAddCaseComment(id);
  const staffReply = useStaffReply(id);
  const reply = staff ? staffReply : clientReply;
  const clientSetOpen = useSetCaseOpen(id);
  const staffSetOpen = useStaffSetCaseOpen(id);
  const setOpen = staff ? staffSetOpen : clientSetOpen;
  const upload = useUploadAttachment();
  const fileInput = useRef<HTMLInputElement>(null);

  const entries = useMemo<TimelineEntry[]>(
    () =>
      (ticket.data?.timeline ?? []).map((t) => ({
        id: t.id,
        at: t.at,
        authorKind: t.author_kind,
        authorName: t.author_name,
        body: t.body,
        via: t.via,
        subject: t.kind === "email" ? t.subject : null,
        internal: t.internal,
      })),
    [ticket.data?.timeline],
  );

  if (ticket.isLoading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-full max-w-96" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-96 lg:col-span-2" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  if (ticket.isError || !ticket.data)
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorAlert
          title="We couldn't open this ticket."
          error={ticket.error}
          onRetry={() => void ticket.refetch()}
        />
      </div>
    );

  const t = ticket.data;

  /** Uploads one by one; returns how many made it (failures toast). */
  const uploadFiles = async (
    files: File[],
    ownerType: "case" | "case_comment",
    ownerId: string,
  ) => {
    let uploaded = 0;
    for (const file of files) {
      try {
        await upload.mutateAsync({ ownerType, ownerId, file });
        uploaded += 1;
      } catch (e) {
        toast.error(`${file.name}: ${messageOf(e)}`);
      }
    }
    return uploaded;
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <BackLink />
      <div className="space-y-3">
        <h1 className="text-xl font-bold tracking-tight lg:text-2xl">
          {t.subject}
        </h1>
        <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-sm">
          <TicketStatusBadge status={t.status} />
          {t.type ? <Badge variant="outline">{t.type}</Badge> : null}
          <LabelBadges labels={t.labels} options={me?.labels} />
          <span className="flex items-center gap-1">
            <Calendar className="size-4" />
            Opened {timeAgo(t.created_at)}
          </span>
          <span className="font-mono text-xs">
            {shortCaseNumber(t.case_number)}
          </span>
          {staff ? (
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/a/crm/cases/${t.id}`}>
                <ExternalLink />
                Open in CRM
              </Link>
            </Button>
          ) : null}
        </div>
        {t.status.waiting && !t.is_closed ? (
          <Alert className="border-warning/40 bg-warning-subtle text-warning">
            <Hourglass />
            <AlertTitle>
              {staff
                ? "Waiting on the client's reply."
                : "We're waiting on your reply."}
            </AlertTitle>
          </Alert>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <Card variant="framed">
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent>
              {t.description ? (
                <TextWithLinks text={t.description} />
              ) : (
                <p className="text-muted-foreground text-sm">No description.</p>
              )}
            </CardContent>
          </Card>
          <Card variant="framed">
            <CardHeader>
              <CardTitle>Conversation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <Timeline
                entries={entries}
                emptyText="No replies yet. We'll answer here."
              />
              {readOnly ? null : t.can_reply ? (
                <Composer
                  placeholder={
                    t.is_closed
                      ? "Reply to reopen this ticket…"
                      : "Write a reply…"
                  }
                  maxLength={4000}
                  pending={reply.isPending || upload.isPending}
                  allowAttachments
                  allowInternal={staff}
                  submitLabel={
                    t.is_closed && !staff ? "Reply and reopen" : "Send reply"
                  }
                  onSubmit={async ({ body, files, internal }) => {
                    try {
                      const res = staff
                        ? await staffReply.mutateAsync({ body, internal })
                        : await clientReply.mutateAsync(body);
                      await uploadFiles(files, "case_comment", res.id);
                    } catch (e) {
                      toast.error(messageOf(e));
                      throw e;
                    }
                  }}
                />
              ) : (
                <p className="text-muted-foreground text-sm">
                  This ticket is closed. Open a new ticket if you need more
                  help.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          {readOnly ? null : (
            <Card variant="framed">
              <CardHeader>
                <CardTitle>Actions</CardTitle>
              </CardHeader>
              <CardContent>
                {t.is_closed ? (
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={setOpen.isPending}
                    onClick={() =>
                      setOpen.mutate(true, {
                        onSuccess: () => toast.success("Ticket reopened."),
                        onError: (e) => toast.error(messageOf(e)),
                      })
                    }
                  >
                    <RotateCcw />
                    Reopen ticket
                  </Button>
                ) : (
                  <ConfirmAction
                    trigger={
                      <Button
                        variant="outline"
                        className="w-full"
                        disabled={setOpen.isPending}
                      >
                        <CheckCircle2 />
                        Close ticket
                      </Button>
                    }
                    title="Close this ticket?"
                    description={
                      staff
                        ? "The client sees it as closed. They can reopen it by replying."
                        : "Close it if everything is sorted. You can reopen it later by replying."
                    }
                    confirmLabel="Close ticket"
                    onConfirm={() =>
                      setOpen.mutate(false, {
                        onSuccess: () =>
                          toast.success(
                            staff ? "Ticket closed." : "Ticket closed. Thanks!",
                          ),
                        onError: (e) => toast.error(messageOf(e)),
                      })
                    }
                  />
                )}
              </CardContent>
            </Card>
          )}

          <Card variant="framed">
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail
                icon={Calendar}
                label="Created"
                value={formatDateTime(t.created_at)}
              />
              <Detail
                icon={Clock}
                label="Last updated"
                value={timeAgo(t.last_activity_at)}
              />
              {t.closed_date ? (
                <Detail
                  icon={CheckCircle2}
                  label="Closed"
                  value={formatDateTime(t.closed_date)}
                />
              ) : null}
              {staff ? (
                <Detail
                  icon={Building2}
                  label="Client"
                  value={t.account_name ?? "—"}
                />
              ) : null}
              <Detail
                icon={User}
                label="Requested by"
                value={t.mine ? "You" : (t.contact_name ?? "—")}
              />
              <Detail
                icon={UserRound}
                label="Handled by"
                value={t.owner_name ?? "Our team"}
              />
              {t.priority ? (
                <div className="flex items-center justify-between">
                  <span className="font-medium">Priority</span>
                  <PriorityBadge priority={t.priority} />
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card variant="framed">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Paperclip className="size-4" />
                Attachments
                {t.attachments.length ? (
                  <span className="text-muted-foreground text-sm font-normal">
                    ({t.attachments.length})
                  </span>
                ) : null}
              </CardTitle>
              {readOnly ? null : (
                <CardAction>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []).filter(
                        (f) => {
                          const problem = attachmentProblem(f);
                          if (problem) toast.error(`${f.name}: ${problem}`);
                          return !problem;
                        },
                      );
                      e.target.value = "";
                      void uploadFiles(files, "case", t.id).then((n) => {
                        if (n)
                          toast.success(
                            n === 1 ? "File uploaded." : `${n} files uploaded.`,
                          );
                      });
                    }}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={upload.isPending}
                    onClick={() => fileInput.current?.click()}
                  >
                    Add
                  </Button>
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              <AttachmentList attachments={t.attachments} />
            </CardContent>
          </Card>

          {t.reply_address && !staff ? (
            <Card variant="framed">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Mail className="size-4" />
                  Reply by email
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="text-muted-foreground">
                  Reply to our emails about this ticket, or write to:
                </p>
                <div className="flex items-center gap-2">
                  <code className="bg-muted min-w-0 flex-1 truncate rounded px-2 py-1 text-xs">
                    {t.reply_address}
                  </code>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Copy address"
                    onClick={() => {
                      navigator.clipboard.writeText(t.reply_address ?? "").then(
                        () => toast.success("Address copied."),
                        () => toast.error("Couldn't copy. Select it instead."),
                      );
                    }}
                  >
                    <Copy />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Button variant="ghost" size="sm" className="w-fit" asChild>
      <Link href={PORTAL_PATHS.tickets}>
        <ArrowLeft />
        Tickets
      </Link>
    </Button>
  );
}

function Detail({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Calendar;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="text-muted-foreground mt-0.5 size-4" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{label}</div>
        <div className="text-muted-foreground truncate">{value}</div>
      </div>
    </div>
  );
}
