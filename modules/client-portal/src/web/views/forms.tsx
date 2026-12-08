"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Checkbox } from "@acme/ui/checkbox";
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

import type { PortalForm, PortalFormField } from "../../types";
import { shortCaseNumber } from "../../format";
import {
  messageOf,
  usePortalForm,
  usePortalForms,
  usePortalMe,
  useSubmitForm,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { EmptyState, ErrorAlert, PageHeader } from "../components/primitives";

const ACTION_HINT: Record<PortalForm["action"], string> = {
  case: "Opens a ticket",
  opportunity: "Sends a request to our team",
  store: "Sends us your answers",
};

/** Requests: the forms staff chose to show in the portal. */
export function PortalForms() {
  const staff = !!usePortalMe().data?.is_staff;
  const forms = usePortalForms();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Requests"
        description={
          staff
            ? "The request forms clients fill in. Each submission becomes a ticket (a CRM case), an opportunity, or is stored, as set in the portal settings."
            : "Ask for something specific: access, a quote, a change."
        }
      />
      {forms.isError ? (
        <ErrorAlert
          title="We couldn't load the request forms."
          error={forms.error}
          onRetry={() => void forms.refetch()}
        />
      ) : forms.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      ) : !forms.data?.forms.length ? (
        <Card variant="framed">
          <CardContent>
            <EmptyState
              icon={ClipboardList}
              title="No request forms yet"
              description={
                staff
                  ? "Add a form in the CMS (Marketing → Forms), then show it in the portal settings."
                  : "Open a ticket or send us a message instead."
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {forms.data.forms.map((f) => (
            <Link
              key={f.id}
              href={`${PORTAL_PATHS.forms}/${f.id}`}
              className="block"
            >
              <Card
                variant="framed"
                className="hover:ring-foreground/20 h-full transition"
              >
                <CardHeader>
                  <CardTitle>{f.title}</CardTitle>
                  {f.description ? (
                    <CardDescription>{f.description}</CardDescription>
                  ) : null}
                </CardHeader>
                <CardContent className="text-muted-foreground text-xs">
                  {ACTION_HINT[f.action]}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** One form. `back` defaults to the Requests list. */
export function PortalFormView({
  id,
  back = { href: PORTAL_PATHS.forms, label: "Requests" },
}: {
  id: string;
  back?: { href: string; label: string };
}) {
  const staff = !!usePortalMe().data?.is_staff;
  const form = usePortalForm(id);
  const submit = useSubmitForm(id);
  const [done, setDone] = useState<{
    kind: string;
    id?: string;
    case_number?: string;
  } | null>(null);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Button variant="ghost" size="sm" className="w-fit" asChild>
        <Link href={back.href}>
          <ArrowLeft />
          {back.label}
        </Link>
      </Button>
      {form.isLoading ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : form.isError || !form.data ? (
        <ErrorAlert
          title="We couldn't open this form."
          error={form.error}
          onRetry={() => void form.refetch()}
        />
      ) : done ? (
        <Card variant="framed">
          <CardContent>
            <EmptyState
              icon={CheckCircle2}
              title="Thanks — we've got it"
              description={
                form.data.form.confirmation ??
                (done.kind === "case"
                  ? `We opened ticket ${shortCaseNumber(done.case_number)} for you.`
                  : "Our team will be in touch.")
              }
            >
              {done.kind === "case" && done.id ? (
                <Button asChild>
                  <Link href={`${PORTAL_PATHS.tickets}/${done.id}`}>
                    View ticket
                  </Link>
                </Button>
              ) : null}
              <Button variant="outline" asChild>
                <Link href={PORTAL_PATHS.home}>Back to overview</Link>
              </Button>
            </EmptyState>
          </CardContent>
        </Card>
      ) : (
        <Card variant="framed">
          <CardHeader>
            <CardTitle>{form.data.form.title}</CardTitle>
            {form.data.form.description ? (
              <CardDescription>{form.data.form.description}</CardDescription>
            ) : null}
          </CardHeader>
          {staff ? (
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">
                Clients submit this form; staff edit it in the CMS.
              </span>
              <Button variant="outline" size="sm" asChild>
                <a href={`/admin/collections/forms/${id}`}>
                  <ExternalLink />
                  Edit form
                </a>
              </Button>
            </CardContent>
          ) : null}
          <CardContent>
            <fieldset disabled={staff} className="contents">
              <PayloadFormRenderer
                form={form.data.form}
                pending={submit.isPending}
                onSubmit={(values) =>
                  submit.mutate(values, {
                    onSuccess: (res) => setDone(res),
                    onError: (e) => toast.error(messageOf(e)),
                  })
                }
              />
            </fieldset>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/**
 * Renders a Payload form-builder form with the kit's components. The
 * server validates again against the form's own definition.
 */
export function PayloadFormRenderer({
  form,
  pending,
  onSubmit,
}: {
  form: PortalForm;
  pending?: boolean;
  onSubmit: (values: Record<string, unknown>) => void;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(
      form.fields
        .filter((f) => f.blockType !== "message")
        .map((f) => [
          f.name,
          f.defaultValue ?? (f.blockType === "checkbox" ? false : ""),
        ]),
    ),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (name: string, v: unknown) =>
    setValues((cur) => ({ ...cur, [name]: v }));

  const validate = () => {
    const next: Record<string, string> = {};
    for (const f of form.fields) {
      if (f.blockType === "message") continue;
      const v = values[f.name];
      if (
        f.required &&
        (v === "" || v === null || v === undefined || v === false)
      )
        next[f.name] = `${f.label} is required`;
      if (
        f.blockType === "email" &&
        typeof v === "string" &&
        v &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
      )
        next[f.name] = "Enter a valid email";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (validate()) onSubmit(values);
      }}
    >
      {form.fields.map((f, i) => (
        <FieldBlock
          key={`${f.name}-${i}`}
          field={f}
          value={values[f.name]}
          error={errors[f.name]}
          onChange={(v) => set(f.name, v)}
        />
      ))}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : form.submitLabel}
        </Button>
      </div>
    </form>
  );
}

function asText(v: unknown): string {
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

function FieldBlock({
  field: f,
  value,
  error,
  onChange,
}: {
  field: PortalFormField;
  value: unknown;
  error?: string;
  onChange: (v: unknown) => void;
}) {
  const id = `form-${f.name}`;
  const wide =
    !f.width ||
    f.width > 50 ||
    f.blockType === "textarea" ||
    f.blockType === "message";
  const label = (
    <Label htmlFor={id}>
      {f.label}
      {f.required ? <span className="text-destructive"> *</span> : null}
    </Label>
  );
  let control: React.ReactNode;
  switch (f.blockType) {
    case "message":
      return (
        <p className="text-muted-foreground text-sm whitespace-pre-wrap sm:col-span-2">
          {f.text}
        </p>
      );
    case "textarea":
      control = (
        <Textarea
          id={id}
          rows={5}
          value={asText(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case "checkbox":
      return (
        <div className="flex items-center gap-2 sm:col-span-2">
          <Checkbox
            id={id}
            checked={value === true}
            onCheckedChange={(v) => onChange(v === true)}
          />
          {label}
          {error ? (
            <span className="text-destructive text-xs">{error}</span>
          ) : null}
        </div>
      );
    case "select":
      control = (
        <Select value={asText(value)} onValueChange={onChange}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue placeholder="Choose…" />
          </SelectTrigger>
          <SelectContent>
            {(f.options ?? []).map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
      break;
    default:
      control = (
        <Input
          id={id}
          type={
            f.blockType === "email"
              ? "email"
              : f.blockType === "number"
                ? "number"
                : "text"
          }
          value={asText(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
  return (
    <div className={wide ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
      {label}
      {control}
      {error ? <p className="text-destructive text-xs">{error}</p> : null}
    </div>
  );
}
