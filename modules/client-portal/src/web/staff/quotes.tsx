"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ChevronsUpDown,
  Plus,
  ReceiptText,
  Send,
  Trash2,
  X,
} from "lucide-react";

import { useSupabase } from "@acme/api";
import { useLookupSearch, useLookupTitles } from "@acme/mod-crm";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@acme/ui/command";
import { DatePicker } from "@acme/ui/date-picker";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@acme/ui/popover";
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

import type { Quote } from "../../types";
import { formatDate, formatMoney, timeAgo } from "../../format";
import {
  messageOf,
  useQuote,
  useQuotes,
  useSaveQuote,
  useSendQuote,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { quoteLineSchema, quoteSchema } from "../../validators/portal";
import { useLeaveGuard } from "../components/leave-guard";
import {
  ConfirmAction,
  EmptyState,
  ErrorAlert,
  PageHeader,
} from "../components/primitives";
import { QuoteDocument, QuoteStatusBadge } from "../views/quotes";

/**
 * Where these quotes live: /a/quotes (staff on the client page, "All
 * workspaces") or the staff tools' /a/portal/quotes.
 */
function useBase(): string {
  const pathname = usePathname();
  return pathname === PORTAL_PATHS.quotes ||
    pathname.startsWith(`${PORTAL_PATHS.quotes}/`)
    ? PORTAL_PATHS.quotes
    : PORTAL_PATHS.staffQuotes;
}

/** Staff: every quote, newest first. */
export function StaffQuotes() {
  const BASE = useBase();
  const quotes = useQuotes();
  const router = useRouter();
  const contacts = useLookupTitles(
    "contact",
    (quotes.data ?? []).map((q) => q.contact_id),
  );
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Quotes"
        description="Draft a quote from an opportunity, send it, and the client accepts or declines in the portal."
        actions={
          <Button asChild>
            <Link href={`${BASE}/new`}>
              <Plus />
              New quote
            </Link>
          </Button>
        }
      />
      {quotes.isError ? (
        <ErrorAlert
          title="We couldn't load quotes."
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
              description="Create one here, or from an opportunity in the CRM (More → Create quote)."
            />
          </CardContent>
        </Card>
      ) : (
        <Card variant="framed" className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Quote</TableHead>
                <TableHead className="hidden sm:table-cell">Client</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Updated</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {quotes.data.map((q) => (
                <TableRow
                  key={q.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`${BASE}/${q.id}`)}
                >
                  <TableCell>
                    <Link
                      href={`${BASE}/${q.id}`}
                      className="font-medium hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {q.title}
                    </Link>
                    <div className="text-muted-foreground font-mono text-xs">
                      {q.number}
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {contacts.get(q.contact_id) ?? "…"}
                  </TableCell>
                  <TableCell>
                    <QuoteStatusBadge status={q.status} staff />
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell">
                    {timeAgo(q.updated_at)}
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

interface LineDraft {
  key: string;
  description: string;
  quantity: string;
  unit_price: string;
}

let lineSeq = 0;
const lineKey = () => `line-${(lineSeq += 1)}`;
const newLine = (): LineDraft => ({
  key: lineKey(),
  description: "",
  quantity: "1",
  unit_price: "0",
});

/** Staff: create or edit a draft quote; sent quotes are read-only. */
export function StaffQuoteEditor({ id }: { id: string }) {
  const isNew = id === "new";
  const existing = useQuote(isNew ? "" : id);
  if (!isNew && existing.isLoading)
    return <Skeleton className="h-96 rounded-xl" />;
  if (!isNew && (existing.isError || !existing.data))
    return (
      <ErrorAlert
        title="We couldn't open this quote."
        error={existing.error}
        onRetry={() => void existing.refetch()}
      />
    );
  const data = existing.data;
  if (data && data.quote.status !== "draft")
    return (
      <div className="flex w-full max-w-4xl flex-col gap-5">
        <BackToQuotes />
        <PageHeader
          title={data.quote.title}
          eyebrow={<QuoteStatusBadge status={data.quote.status} staff />}
        />
        <QuoteDocument quote={data.quote} lines={data.lines} />
      </div>
    );
  return (
    <NewOrDraft
      key={id}
      quote={data?.quote ?? null}
      initialLines={data?.lines ?? []}
    />
  );
}

/** A new quote from a CRM opportunity starts with its name and contact. */
function NewOrDraft({
  quote,
  initialLines,
}: {
  quote: Quote | null;
  initialLines: { description: string; quantity: number; unit_price: number }[];
}) {
  const params = useSearchParams();
  const db = useSupabase();
  const opportunityId = quote ? null : params.get("opportunity");
  const opp = useQuery({
    queryKey: ["client-portal", "quote-opportunity", opportunityId],
    enabled: !!opportunityId,
    queryFn: async (): Promise<{
      id: string;
      name: string;
      contact_id: string | null;
    } | null> => {
      const { data, error: e } = await (db as unknown as SupabaseClient)
        .from("mod_crm_opportunities")
        .select("id, name, contact_id")
        .eq("id", opportunityId ?? "")
        .maybeSingle();
      if (e) throw e;
      return data;
    },
  });
  if (opportunityId && opp.isLoading)
    return <Skeleton className="h-96 rounded-xl" />;
  return (
    <DraftEditor
      quote={quote}
      initialLines={initialLines}
      prefill={
        opp.data
          ? {
              opportunityId: opp.data.id,
              title: opp.data.name,
              contactId: opp.data.contact_id ?? "",
            }
          : null
      }
    />
  );
}

function BackToQuotes() {
  const BASE = useBase();
  return (
    <Button variant="ghost" size="sm" className="w-fit" asChild>
      <Link href={BASE}>
        <ArrowLeft />
        Quotes
      </Link>
    </Button>
  );
}

function DraftEditor({
  quote,
  initialLines,
  prefill,
}: {
  quote: Quote | null;
  initialLines: { description: string; quantity: number; unit_price: number }[];
  prefill: { opportunityId: string; title: string; contactId: string } | null;
}) {
  const BASE = useBase();
  const router = useRouter();
  const save = useSaveQuote();
  const send = useSendQuote();
  const [contactId, setContactId] = useState(
    quote?.contact_id ?? prefill?.contactId ?? "",
  );
  const [opportunityId, setOpportunityId] = useState(
    quote?.opportunity_id ?? prefill?.opportunityId ?? "",
  );
  const [title, setTitle] = useState(quote?.title ?? prefill?.title ?? "");
  const [validUntil, setValidUntil] = useState(quote?.valid_until ?? "");
  const [discount, setDiscount] = useState(String(quote?.discount ?? 0));
  const [taxRate, setTaxRate] = useState(String(quote?.tax_rate ?? 0));
  const [notes, setNotes] = useState(quote?.notes ?? "");
  const [terms, setTerms] = useState(quote?.terms ?? "");
  const [lines, setLines] = useState<LineDraft[]>(() =>
    initialLines.length
      ? initialLines.map((l) => ({
          key: lineKey(),
          description: l.description,
          quantity: String(l.quantity),
          unit_price: String(l.unit_price),
        }))
      : [newLine()],
  );
  const [error, setError] = useState<string | null>(null);

  // Unsaved changes: the form compared with what it loaded.
  const snapshot = JSON.stringify([
    contactId,
    opportunityId,
    title,
    validUntil,
    discount,
    taxRate,
    notes,
    terms,
    lines.map((l) => [l.description, l.quantity, l.unit_price]),
  ]);
  const [loaded] = useState(snapshot);
  const guard = useLeaveGuard(snapshot !== loaded);

  const subtotal = useMemo(
    () =>
      lines.reduce(
        (s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0),
        0,
      ),
    [lines],
  );
  const total =
    Math.max(subtotal - (Number(discount) || 0), 0) *
    (1 + (Number(taxRate) || 0) / 100);

  const persist = async () => {
    const parsed = quoteSchema.safeParse({
      title,
      contact_id: contactId,
      opportunity_id: opportunityId || null,
      valid_until: validUntil || null,
      discount,
      tax_rate: taxRate,
      notes: notes || null,
      terms: terms || null,
    });
    if (!parsed.success)
      throw new Error(parsed.error.issues[0]?.message ?? "Check the quote");
    const parsedLines = lines
      .filter((l) => l.description.trim())
      .map((l) => {
        const r = quoteLineSchema.safeParse(l);
        if (!r.success)
          throw new Error(r.error.issues[0]?.message ?? "Check the lines");
        return r.data;
      });
    if (!parsedLines.length) throw new Error("Add at least one line");
    return save.mutateAsync({
      id: quote?.id,
      values: parsed.data,
      lines: parsedLines,
    });
  };

  const onSave = async (andSend: boolean) => {
    setError(null);
    let saved: { id: string } | null = null;
    try {
      saved = await persist();
      if (andSend) {
        await send.mutateAsync(saved.id);
        toast.success("Quote sent to the client.");
      } else toast.success("Draft saved.");
      guard.allowLeave();
      router.push(`${BASE}/${saved.id}`);
    } catch (e) {
      if (saved && !quote) {
        // Saved, but sending failed: continue on the saved draft so a retry
        // sends it instead of inserting a second one.
        toast.error(`Saved as a draft, but not sent: ${messageOf(e)}`);
        guard.allowLeave();
        router.replace(`${BASE}/${saved.id}`);
        return;
      }
      setError(messageOf(e));
    }
  };

  const busy = save.isPending || send.isPending;
  return (
    <div className="flex w-full max-w-4xl flex-col gap-5">
      {guard.dialog}
      <BackToQuotes />
      <PageHeader
        title={quote ? `Edit ${quote.number}` : "New quote"}
        description="Drafts are visible to staff only. Sending notifies the client."
        actions={
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void onSave(false)}
            >
              Save draft
            </Button>
            <ConfirmAction
              trigger={
                <Button disabled={busy}>
                  <Send />
                  Send to client
                </Button>
              }
              title="Send this quote to the client?"
              description="They get a notification and can accept or decline it. A sent quote can't be edited."
              confirmLabel="Send quote"
              onConfirm={() => onSave(true)}
            />
          </>
        }
      />
      {error ? (
        <ErrorAlert title="The quote wasn't saved." error={new Error(error)} />
      ) : null}
      <Card variant="framed">
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="q-title">Title</Label>
            <Input
              id="q-title"
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <CrmPicker
            object="contact"
            label="Client contact"
            value={contactId}
            onChange={setContactId}
          />
          <CrmPicker
            object="opportunity"
            label="Opportunity (optional)"
            value={opportunityId}
            onChange={setOpportunityId}
          />
          <div className="space-y-1.5">
            <Label htmlFor="q-valid">Valid until</Label>
            <DatePicker
              id="q-valid"
              size="default"
              className="w-full"
              value={validUntil}
              onChange={(v) => setValidUntil(v ?? "")}
              placeholder="Portal default"
            />
            <p className="text-muted-foreground text-xs">
              Empty: the portal default from today.
            </p>
          </div>
        </CardContent>
      </Card>
      <Card variant="framed">
        <CardHeader>
          <CardTitle>Lines</CardTitle>
          <CardDescription>
            Totals update as you type; the database computes the final amounts.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Description</TableHead>
                <TableHead className="w-24 text-right">Qty</TableHead>
                <TableHead className="w-32 text-right">Unit price</TableHead>
                <TableHead className="w-28 text-right">Amount</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l, i) => (
                <TableRow key={l.key}>
                  <TableCell className="min-w-48">
                    <Input
                      aria-label={`Line ${i + 1} description`}
                      value={l.description}
                      onChange={(e) =>
                        setLines(
                          lines.map((x) =>
                            x.key === l.key
                              ? { ...x, description: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      aria-label={`Line ${i + 1} quantity`}
                      inputMode="decimal"
                      className="min-w-16 text-right"
                      value={l.quantity}
                      onChange={(e) =>
                        setLines(
                          lines.map((x) =>
                            x.key === l.key
                              ? { ...x, quantity: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      aria-label={`Line ${i + 1} unit price`}
                      inputMode="decimal"
                      className="min-w-24 text-right"
                      value={l.unit_price}
                      onChange={(e) =>
                        setLines(
                          lines.map((x) =>
                            x.key === l.key
                              ? { ...x, unit_price: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(
                      (Number(l.quantity) || 0) * (Number(l.unit_price) || 0),
                      quote?.currency,
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove line ${i + 1}`}
                      onClick={() =>
                        setLines(lines.filter((x) => x.key !== l.key))
                      }
                    >
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLines([...lines, newLine()])}
          >
            <Plus />
            Add line
          </Button>
          <div className="ml-auto grid w-full max-w-xs grid-cols-2 items-center gap-2 text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="text-right tabular-nums">
              {formatMoney(subtotal, quote?.currency)}
            </span>
            <Label
              htmlFor="q-discount"
              className="text-muted-foreground font-normal"
            >
              Discount
            </Label>
            <Input
              id="q-discount"
              inputMode="decimal"
              className="h-8 text-right"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
            <Label
              htmlFor="q-tax"
              className="text-muted-foreground font-normal"
            >
              Tax rate (%)
            </Label>
            <Input
              id="q-tax"
              inputMode="decimal"
              className="h-8 text-right"
              value={taxRate}
              onChange={(e) => setTaxRate(e.target.value)}
            />
            <span className="border-t pt-2 font-semibold">Total</span>
            <span className="border-t pt-2 text-right font-semibold tabular-nums">
              {formatMoney(total, quote?.currency)}
            </span>
          </div>
        </CardContent>
      </Card>
      <Card variant="framed">
        <CardHeader>
          <CardTitle>Notes and terms</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="q-notes">Notes for the client</Label>
            <Textarea
              id="q-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="q-terms">Terms</Label>
            <Textarea
              id="q-terms"
              rows={4}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              placeholder="Empty: the portal's default terms."
            />
          </div>
          {quote?.valid_until ? (
            <p className="text-muted-foreground text-xs">
              Currently valid until {formatDate(quote.valid_until)}.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Search the company CRM for a contact or opportunity (staff): a combobox
 * (popover + command, design system §4.6), usable from the keyboard.
 */
function CrmPicker({
  object,
  label,
  value,
  onChange,
}: {
  object: "contact" | "opportunity";
  label: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const results = useLookupSearch(object, q, open);
  const titles = useLookupTitles(object, [value || null]);
  const id = `pick-${object}`;
  const noun = object === "contact" ? "contacts" : "opportunities";
  const pick = (next: string) => {
    onChange(next);
    setQ("");
    setOpen(false);
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            data-empty={!value}
            className="data-[empty=true]:text-muted-foreground w-full justify-between font-normal"
          >
            <span className="truncate">
              {value ? (titles.get(value) ?? "…") : `Search ${noun}…`}
            </span>
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-(--radix-popover-trigger-width) p-0"
          align="start"
        >
          {/* The CRM searches on the server: no client-side filtering. */}
          <Command shouldFilter={false}>
            <CommandInput
              value={q}
              onValueChange={setQ}
              placeholder={`Search ${noun}…`}
            />
            <CommandList>
              {results.isFetched ? (
                <CommandEmpty>No matches.</CommandEmpty>
              ) : null}
              {(results.data ?? []).map((r) => (
                <CommandItem
                  key={r.id}
                  value={r.id}
                  onSelect={() => pick(r.id)}
                >
                  <Check
                    className={value === r.id ? "opacity-100" : "opacity-0"}
                  />
                  {typeof r.name === "string" ? r.name : r.id}
                </CommandItem>
              ))}
              {value ? (
                <CommandItem value="__clear" onSelect={() => pick("")}>
                  <X />
                  Clear
                </CommandItem>
              ) : null}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
