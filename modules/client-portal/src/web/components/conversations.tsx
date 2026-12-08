"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, MessagesSquare, Search, Send } from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import { Card } from "@acme/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { Skeleton } from "@acme/ui/skeleton";
import { Textarea } from "@acme/ui/textarea";
import { toast } from "@acme/ui/toast";

import type { ThreadSummary } from "../../types";
import type { TimelineEntry } from "./timeline";
import { timeAgo } from "../../format";
import {
  messageOf,
  useCreateThread,
  useMarkThreadRead,
  useMessages,
  usePortalMe,
  useSendMessage,
  useThread,
} from "../../hooks/use-portal";
import { PREVIEW_READ_ONLY } from "../../preview";
import { newThreadSchema } from "../../validators/portal";
import { Composer } from "./composer";
import { EmptyState, ErrorAlert, PersonAvatar } from "./primitives";
import { Timeline } from "./timeline";

/**
 * Two-pane conversations: list on the left, the selected conversation on
 * the right; on phones, one pane at a time. Rebuilt from one-portal's chat
 * layout (itself from shadcn-admin) on the kit's components.
 */
export function ConversationsLayout({
  threads,
  loading,
  selectedId,
  hrefFor,
  listHeader,
  listFilters,
  renderPane,
  staff = false,
}: {
  threads: ThreadSummary[];
  loading: boolean;
  selectedId: string | null;
  hrefFor: (id: string) => string;
  listHeader: React.ReactNode;
  listFilters?: React.ReactNode;
  renderPane: (id: string) => React.ReactNode;
  staff?: boolean;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return threads;
    return threads.filter((x) =>
      [x.subject, x.last_message_preview, x.contact_name, x.account_name]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(t)),
    );
  }, [threads, q]);

  return (
    <Card
      variant="framed"
      className="grid h-[calc(100svh-14rem-var(--app-bottom-inset,0px))] min-h-[420px] grid-cols-[minmax(0,1fr)] gap-0 overflow-hidden py-0 md:grid-cols-[320px_minmax(0,1fr)]"
    >
      <aside
        className={cn(
          "flex min-h-0 flex-col border-r",
          selectedId && "hidden md:flex",
        )}
      >
        <div className="space-y-3 border-b p-3">
          {listHeader}
          <div className="relative">
            <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search conversations…"
              aria-label="Search conversations"
              className="h-8 pl-8"
            />
          </div>
          {listFilters}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              {q ? "No conversations match." : "No conversations yet."}
            </p>
          ) : (
            <ul>
              {shown.map((t) => (
                <li key={t.id}>
                  <Link
                    href={hrefFor(t.id)}
                    aria-current={t.id === selectedId ? "page" : undefined}
                    className={cn(
                      "hover:bg-muted/60 flex gap-3 border-b px-3 py-3",
                      t.id === selectedId && "bg-muted",
                    )}
                  >
                    <PersonAvatar
                      name={staff ? t.contact_name : "Support"}
                      kind={staff ? "client" : "staff"}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            "truncate text-sm",
                            t.unread ? "font-semibold" : "font-medium",
                          )}
                        >
                          {staff ? (t.contact_name ?? "Client") : t.subject}
                        </span>
                        <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                          {timeAgo(t.last_message_at)}
                        </span>
                      </span>
                      {staff ? (
                        <span className="block truncate text-xs">
                          {t.subject}
                          {t.account_name ? ` · ${t.account_name}` : ""}
                        </span>
                      ) : null}
                      <span className="text-muted-foreground flex items-center gap-2 text-xs">
                        <span className="truncate">
                          {t.last_message_kind === (staff ? "staff" : "client")
                            ? "You: "
                            : ""}
                          {t.last_message_preview}
                        </span>
                        <span className="ml-auto flex shrink-0 items-center gap-1">
                          {t.status === "closed" ? (
                            <Badge variant="neutral" className="h-5">
                              Closed
                            </Badge>
                          ) : null}
                          {t.unread ? (
                            <Badge
                              className="h-5 min-w-5 rounded-full px-1.5"
                              aria-label={`${t.unread} unread`}
                            >
                              {t.unread}
                            </Badge>
                          ) : null}
                        </span>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
      <section
        className={cn("flex min-h-0 flex-col", !selectedId && "hidden md:flex")}
      >
        {selectedId ? (
          renderPane(selectedId)
        ) : (
          <EmptyState
            icon={MessagesSquare}
            title="Pick a conversation"
            description={
              staff
                ? "Messages clients send in the portal or by email land here."
                : "Start a conversation with our team, or open one on the left."
            }
          />
        )}
      </section>
    </Card>
  );
}

/** One conversation: header, messages, reply box. */
export function ThreadPane({
  id,
  backHref,
  staff = false,
  clientName,
  actions,
}: {
  id: string;
  backHref: string;
  staff?: boolean;
  /** The client's name (staff see it; clients see their own name). */
  clientName?: string | null;
  actions?: React.ReactNode;
}) {
  const me = usePortalMe().data;
  // Member preview / staff client view: read-only (011, 013).
  const readOnly = !!me?.preview;
  const thread = useThread(id);
  const messages = useMessages(id);
  const send = useSendMessage(id);
  const markRead = useMarkThreadRead(id);
  const bottom = useRef<HTMLDivElement>(null);
  const count = messages.data?.length ?? 0;

  useEffect(() => {
    if (count) {
      markRead.mutate();
      bottom.current?.scrollIntoView({ block: "end" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, count]);

  const entries: TimelineEntry[] = (messages.data ?? []).map((m) => ({
    id: m.id,
    at: m.created_at,
    authorKind: m.author_kind,
    authorName:
      m.author_kind === "client"
        ? staff
          ? (clientName ?? "Client")
          : (me?.client?.name ?? "You")
        : // Clients can't read staff profiles: a teammate shows as "Support".
          null,
    body: m.body,
    via: m.channel,
    internal: m.is_internal,
  }));

  return (
    <>
      <header className="flex items-center gap-2 border-b p-3">
        <Button variant="ghost" size="icon-sm" className="md:hidden" asChild>
          <Link href={backHref} aria-label="Back to conversations">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          {thread.isPending ? (
            <Skeleton className="h-5 w-48 max-w-full" />
          ) : (
            <h2 className="truncate font-semibold">
              {thread.data?.subject ?? "Conversation"}
            </h2>
          )}
          {thread.data?.status === "closed" ? (
            <p className="text-muted-foreground text-xs">
              Closed — a new message reopens it.
            </p>
          ) : null}
        </div>
        {actions}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {messages.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : messages.isError || thread.isError ? (
          <ErrorAlert
            title="We couldn't load this conversation."
            error={messages.error ?? thread.error}
            onRetry={() => {
              void thread.refetch();
              void messages.refetch();
            }}
          />
        ) : (
          <Timeline entries={entries} emptyText="No messages yet." />
        )}
        <div ref={bottom} />
      </div>
      {readOnly ? null : (
        <div className="border-t p-3">
          <Composer
            placeholder={staff ? "Reply to the client…" : "Write a message…"}
            maxLength={8000}
            pending={send.isPending}
            allowInternal={staff}
            onSubmit={async ({ body, internal }) => {
              try {
                await send.mutateAsync({ body, internal });
              } catch (e) {
                toast.error(messageOf(e));
                throw e;
              }
            }}
          />
        </div>
      )}
    </>
  );
}

/** Start a conversation (ported from one-portal's new-chat dialog). */
export function NewThreadDialog({
  open,
  onOpenChange,
  hrefFor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hrefFor: (id: string) => string;
}) {
  const me = usePortalMe().data;
  const router = useRouter();
  const create = useCreateThread();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [accountId, setAccountId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const accounts = me?.client?.accounts ?? [];

  const submit = async () => {
    if (!me?.client) return;
    const contactId = me.client.contact_id;
    if (!contactId) {
      toast.error(PREVIEW_READ_ONLY);
      return;
    }
    const parsed = newThreadSchema.safeParse({
      subject,
      body,
      accountId: accountId !== "" ? accountId : (accounts[0]?.id ?? null),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form");
      return;
    }
    setError(null);
    try {
      const t = await create.mutateAsync({
        contactId,
        accountId: parsed.data.accountId ?? null,
        subject: parsed.data.subject,
        body: parsed.data.body,
      });
      setSubject("");
      setBody("");
      onOpenChange(false);
      router.push(hrefFor(t.id));
    } catch (e) {
      toast.error(messageOf(e));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New message</DialogTitle>
          <DialogDescription>
            Our team replies here
            {me?.features.reply_by_email ? " and by email" : ""}. For a problem
            to fix, a ticket is better.
          </DialogDescription>
        </DialogHeader>
        <form
          id="new-thread"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="thread-subject">Subject</Label>
            <Input
              id="thread-subject"
              autoFocus
              maxLength={200}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          {accounts.length > 1 ? (
            <div className="space-y-1.5">
              <Label htmlFor="thread-account">On behalf of</Label>
              <Select
                value={accountId || accounts[0]?.id}
                onValueChange={setAccountId}
              >
                <SelectTrigger id="thread-account" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="thread-body">Message</Label>
            <Textarea
              id="thread-body"
              rows={6}
              maxLength={8000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="new-thread" disabled={create.isPending}>
            <Send />
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
