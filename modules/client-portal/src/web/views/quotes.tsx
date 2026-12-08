"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Plus, ReceiptText, X } from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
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
import { Skeleton } from "@acme/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";
import { Textarea } from "@acme/ui/textarea";
import { toast } from "@acme/ui/toast";

import type { Quote, QuoteLine, QuoteStatus } from "../../types";
import { formatDate, formatDateTime, formatMoney } from "../../format";
import {
  messageOf,
  usePortalMe,
  useQuote,
  useQuotes,
  useRespondQuote,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { acceptQuoteSchema } from "../../validators/portal";
import {
  EmptyState,
  ErrorAlert,
  PageHeader,
  ToneBadge,
} from "../components/primitives";
import { TextWithLinks } from "../components/text-with-links";

export const QUOTE_STATUS: Record<
  QuoteStatus,
  { label: string; tone: string }
> = {
  draft: { label: "Draft", tone: "neutral" },
  sent: { label: "Awaiting your decision", tone: "info" },
  accepted: { label: "Accepted", tone: "success" },
  declined: { label: "Declined", tone: "destructive" },
  expired: { label: "Expired", tone: "neutral" },
};

export function QuoteStatusBadge({
  status,
  staff,
}: {
  status: QuoteStatus;
  staff?: boolean;
}) {
  const s = QUOTE_STATUS[status];
  return (
    <ToneBadge tone={s.tone} dot>
      {staff && status === "sent" ? "Sent" : s.label}
    </ToneBadge>
  );
}

/** Quotes sent to the client (drafts are never visible to clients). */
export function PortalQuotes() {
  const quotes = useQuotes();
  const router = useRouter();
  const readOnly = !!usePortalMe().data?.preview;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Quotes"
        description="Proposals from our team, ready for your decision."
        actions={
          readOnly ? null : (
            <Button asChild>
              <Link href={PORTAL_PATHS.quoteRequest}>
                <Plus />
                Request a quote
              </Link>
            </Button>
          )
        }
      />
      {quotes.isError ? (
        <ErrorAlert
          title="We couldn't load your quotes."
          error={quotes.error}
          onRetry={() => void quotes.refetch()}
        />
      ) : quotes.isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : !quotes.data?.length ? (
        <Card variant="framed">
          <CardContent>
            <EmptyState
              icon={ReceiptText}
              title="No quotes yet"
              description="When we send you a quote, it appears here."
            />
          </CardContent>
        </Card>
      ) : (
        <Card variant="framed" className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Quote</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">
                  Valid until
                </TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {quotes.data.map((q) => (
                <TableRow
                  key={q.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`${PORTAL_PATHS.quotes}/${q.id}`)}
                >
                  <TableCell>
                    <Link
                      href={`${PORTAL_PATHS.quotes}/${q.id}`}
                      className="font-medium hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {q.title}
                    </Link>
                    <div className="text-muted-foreground font-mono text-xs">
                      {q.number}
                    </div>
                  </TableCell>
                  <TableCell>
                    <QuoteStatusBadge status={q.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell">
                    {formatDate(q.valid_until)}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {formatMoney(q.total, q.currency)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

/** The quote document, shared by the client page and the staff editor preview. */
export function QuoteDocument({
  quote,
  lines,
}: {
  quote: Quote;
  lines: QuoteLine[];
}) {
  const afterDiscount = Math.max(
    Number(quote.subtotal) - Number(quote.discount),
    0,
  );
  const tax = Number(quote.total) - afterDiscount;
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {quote.title}
          <span className="text-muted-foreground font-mono text-xs font-normal">
            {quote.number}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="whitespace-normal">
                  {l.description}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {Number(l.quantity)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(l.unit_price, quote.currency)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(l.amount, quote.currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <dl className="ml-auto grid w-full max-w-xs grid-cols-2 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="text-right tabular-nums">
            {formatMoney(quote.subtotal, quote.currency)}
          </dd>
          {Number(quote.discount) ? (
            <>
              <dt className="text-muted-foreground">Discount</dt>
              <dd className="text-right tabular-nums">
                −{formatMoney(quote.discount, quote.currency)}
              </dd>
            </>
          ) : null}
          {Number(quote.tax_rate) ? (
            <>
              <dt className="text-muted-foreground">
                Tax ({Number(quote.tax_rate)}%)
              </dt>
              <dd className="text-right tabular-nums">
                {formatMoney(tax, quote.currency)}
              </dd>
            </>
          ) : null}
          <dt className="border-t pt-1 font-semibold">Total</dt>
          <dd className="border-t pt-1 text-right font-semibold tabular-nums">
            {formatMoney(quote.total, quote.currency)}
          </dd>
        </dl>
        {quote.notes ? (
          <div>
            <h3 className="mb-1 text-sm font-semibold">Notes</h3>
            <TextWithLinks
              text={quote.notes}
              className="text-muted-foreground"
            />
          </div>
        ) : null}
        {quote.terms ? (
          <div>
            <h3 className="mb-1 text-sm font-semibold">Terms</h3>
            <TextWithLinks
              text={quote.terms}
              className="text-muted-foreground text-xs"
            />
          </div>
        ) : null}
      </CardContent>
      <CardFooter className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {quote.sent_at ? (
          <span>Sent {formatDateTime(quote.sent_at)}</span>
        ) : null}
        {quote.valid_until ? (
          <span>Valid until {formatDate(quote.valid_until)}</span>
        ) : null}
        {quote.status === "accepted" && quote.accepted_by_name ? (
          <span>
            Accepted by {quote.accepted_by_name} on{" "}
            {formatDateTime(quote.responded_at)}
          </span>
        ) : null}
        {quote.status === "declined" ? (
          <span>
            Declined {formatDateTime(quote.responded_at)}
            {quote.decline_reason ? ` — ${quote.decline_reason}` : ""}
          </span>
        ) : null}
      </CardFooter>
    </Card>
  );
}

export function PortalQuote({ id }: { id: string }) {
  const q = useQuote(id);
  const respond = useRespondQuote(id);
  // Member preview / staff client view: read-only (011, 013).
  const readOnly = !!usePortalMe().data?.preview;
  const [dialog, setDialog] = useState<"accept" | "decline" | null>(null);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const confirm = () => {
    if (dialog === "accept") {
      const parsed = acceptQuoteSchema.safeParse({ name });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Type your name");
        return;
      }
    }
    respond.mutate(
      { accept: dialog === "accept", name: name.trim(), reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(
            dialog === "accept"
              ? "Quote accepted. Thank you!"
              : "Quote declined.",
          );
          setDialog(null);
        },
        onError: (e) => setError(messageOf(e)),
      },
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <Button variant="ghost" size="sm" className="w-fit" asChild>
        <Link href={PORTAL_PATHS.quotes}>
          <ArrowLeft />
          Quotes
        </Link>
      </Button>
      {q.isLoading ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : q.isError || !q.data ? (
        <ErrorAlert
          title="We couldn't open this quote."
          error={q.error}
          onRetry={() => void q.refetch()}
        />
      ) : (
        <>
          <PageHeader
            title={q.data.quote.title}
            eyebrow={<QuoteStatusBadge status={q.data.quote.status} />}
            actions={
              q.data.quote.status === "sent" && !readOnly ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setError(null);
                      setDialog("decline");
                    }}
                  >
                    <X />
                    Decline
                  </Button>
                  <Button
                    onClick={() => {
                      setError(null);
                      setDialog("accept");
                    }}
                  >
                    <Check />
                    Accept quote
                  </Button>
                </>
              ) : null
            }
          />
          <QuoteDocument quote={q.data.quote} lines={q.data.lines} />
        </>
      )}
      <Dialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dialog === "accept" ? "Accept this quote" : "Decline this quote"}
            </DialogTitle>
            <DialogDescription>
              {dialog === "accept"
                ? "Type your full name to accept. This records your acceptance with the date and time."
                : "Let us know why, if you like. We'll follow up."}
            </DialogDescription>
          </DialogHeader>
          <form
            id="quote-response"
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              confirm();
            }}
          >
            {dialog === "accept" ? (
              <div className="space-y-1.5">
                <Label htmlFor="accept-name">Full name</Label>
                <Input
                  id="accept-name"
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="decline-reason">Reason (optional)</Label>
                <Textarea
                  id="decline-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            )}
            {error ? <p className="text-destructive text-sm">{error}</p> : null}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="quote-response"
              variant={dialog === "decline" ? "destructive" : "default"}
              disabled={respond.isPending}
            >
              {dialog === "accept" ? "Accept" : "Decline"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
