"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  ReceiptText,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import { Skeleton } from "@acme/ui/skeleton";
import { Textarea } from "@acme/ui/textarea";
import { toast } from "@acme/ui/toast";

import {
  messageOf,
  usePortalForms,
  usePortalMe,
  useRequestQuote,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { EmptyState } from "../components/primitives";
import { PortalFormView } from "./forms";

const BACK = { href: PORTAL_PATHS.quotes, label: "Quotes" };

/**
 * Request a quote (/a/quotes/request). If staff show a portal form set to
 * "Create an opportunity", that form is the request; otherwise the built-in
 * one below. Either way the request becomes an opportunity in the CRM, which
 * staff turn into a quote (CRM → More → Create quote).
 */
export function PortalQuoteRequest() {
  const me = usePortalMe().data;
  const forms = usePortalForms();
  if (!me) return null;
  if (!me.features.quotes) {
    return (
      <Card variant="framed" className="mx-auto w-full max-w-xl">
        <CardContent>
          <EmptyState
            icon={ReceiptText}
            title="Quotes are turned off"
            description="Message our team and we'll help you from there."
          />
        </CardContent>
      </Card>
    );
  }
  if (me.features.forms && forms.isPending) {
    return <Skeleton className="mx-auto h-96 w-full max-w-2xl rounded-xl" />;
  }
  const form = me.features.forms
    ? forms.data?.forms.find((f) => f.action === "opportunity")
    : undefined;
  if (form) return <PortalFormView key={form.id} id={form.id} back={BACK} />;
  return <BuiltInRequest staff={me.is_staff} />;
}

function BuiltInRequest({ staff }: { staff: boolean }) {
  const request = useRequestQuote();
  const [summary, setSummary] = useState("");
  const [details, setDetails] = useState("");
  const [budget, setBudget] = useState("");
  const [timeline, setTimeline] = useState("");
  const [done, setDone] = useState(false);
  const ready = summary.trim().length > 0 && details.trim().length > 0;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Button variant="ghost" size="sm" className="w-fit" asChild>
        <Link href={BACK.href}>
          <ArrowLeft />
          {BACK.label}
        </Link>
      </Button>
      {done ? (
        <Card variant="framed">
          <CardContent>
            <EmptyState
              icon={CheckCircle2}
              title="Thanks — we've got your request"
              description="We'll prepare a quote and send it here for your decision."
            >
              <Button asChild>
                <Link href={PORTAL_PATHS.quotes}>View all quotes</Link>
              </Button>
            </EmptyState>
          </CardContent>
        </Card>
      ) : (
        <Card variant="framed">
          <CardHeader>
            <CardTitle>Request a quote</CardTitle>
            <CardDescription>
              Tell us what you need. We'll send a quote here for you to accept
              or decline.
            </CardDescription>
          </CardHeader>
          {staff ? (
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">
                Clients send this; each request opens an opportunity in the CRM.
              </span>
              <Button variant="outline" size="sm" asChild>
                <Link href="/a/crm/opportunities">
                  <ExternalLink />
                  Opportunities
                </Link>
              </Button>
            </CardContent>
          ) : null}
          <CardContent>
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!ready) return;
                request.mutate(
                  { summary, details, budget, timeline },
                  {
                    onSuccess: () => setDone(true),
                    onError: (err) => toast.error(messageOf(err)),
                  },
                );
              }}
            >
              <fieldset disabled={staff} className="contents">
                <div className="grid gap-2">
                  <Label htmlFor="quote-summary">
                    What do you need a quote for?
                  </Label>
                  <Input
                    id="quote-summary"
                    maxLength={200}
                    required
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="e.g. A new marketing site"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="quote-details">Details</Label>
                  <Textarea
                    id="quote-details"
                    rows={6}
                    required
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="Scope, quantities, anything we should know"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="quote-budget">Budget (optional)</Label>
                    <Input
                      id="quote-budget"
                      maxLength={200}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="quote-timeline">Needed by (optional)</Label>
                    <Input
                      id="quote-timeline"
                      maxLength={200}
                      value={timeline}
                      onChange={(e) => setTimeline(e.target.value)}
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  className="w-fit"
                  disabled={!ready || request.isPending}
                >
                  {request.isPending ? "Sending…" : "Request quote"}
                </Button>
              </fieldset>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
