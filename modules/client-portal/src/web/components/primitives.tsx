"use client";

import type { LucideIcon } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";

import type { Tone } from "@acme/ui/status-dot";
import { cn } from "@acme/ui";
import { Alert, AlertDescription, AlertTitle } from "@acme/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@acme/ui/alert-dialog";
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
import { StatusDot, toneBadgeVariant, TONES } from "@acme/ui/status-dot";

import { initials } from "../../format";
import { messageOf } from "../../hooks/use-portal";

export function asTone(value: string | null | undefined): Tone {
  return (TONES as readonly string[]).includes(value ?? "")
    ? (value as Tone)
    : "neutral";
}

export function IconChip({
  icon: Icon,
  size = "md",
  className,
}: {
  icon: LucideIcon;
  size?: "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-card text-muted-foreground inline-flex shrink-0 items-center justify-center rounded-full border",
        size === "lg" ? "size-10" : "size-8",
        className,
      )}
    >
      <Icon className={size === "lg" ? "size-5" : "size-4"} />
    </span>
  );
}

/** A tone badge with an optional status dot (the kit's tone map). */
export function ToneBadge({
  tone,
  dot,
  children,
  className,
}: {
  tone: string | null | undefined;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const t = asTone(tone);
  return (
    <Badge variant={toneBadgeVariant(t)} className={className}>
      {dot ? <StatusDot tone={t} /> : null}
      {children}
    </Badge>
  );
}

export function PageHeader({
  icon,
  eyebrow,
  title,
  description,
  actions,
}: {
  icon?: LucideIcon;
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        {icon ? <IconChip icon={icon} size="lg" /> : null}
        <div className="min-w-0">
          {eyebrow ? (
            <div className="text-muted-foreground text-xs">{eyebrow}</div>
          ) : null}
          <h1 className="truncate text-xl font-bold tracking-tight lg:text-2xl">
            {title}
          </h1>
          {description ? (
            <div className="text-muted-foreground mt-0.5 text-sm">
              {description}
            </div>
          ) : null}
        </div>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <IconChip icon={icon} size="lg" />
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-muted-foreground max-w-md text-sm">{description}</p>
      {children ? (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function ErrorAlert({
  title,
  error,
  onRetry,
}: {
  title: string;
  error: unknown;
  onRetry?: () => void;
}) {
  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-3">
        <span>{messageOf(error)}</span>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

export function KpiTile({
  title,
  icon,
  value,
  footer,
  href,
}: {
  title: string;
  icon: LucideIcon;
  /** Undefined while loading: shows a skeleton. */
  value: React.ReactNode;
  footer?: React.ReactNode;
  href?: string;
}) {
  const card = (
    <Card
      variant="framed"
      className={cn(
        "h-full",
        href && "hover:ring-foreground/20 cursor-pointer transition",
      )}
    >
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardAction>
          <IconChip icon={icon} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div className="text-3xl font-semibold tracking-tight tabular-nums">
          {value === undefined ? <Skeleton className="my-1 h-7 w-12" /> : value}
        </div>
        {footer ? (
          <div className="text-muted-foreground text-xs">{footer}</div>
        ) : null}
      </CardContent>
    </Card>
  );
  return href ? (
    <Link
      href={href}
      className="focus-visible:ring-ring/50 block h-full rounded-xl outline-none focus-visible:ring-[3px]"
    >
      {card}
    </Link>
  ) : (
    card
  );
}

export function PersonAvatar({
  name,
  kind,
  className,
}: {
  name: string | null | undefined;
  kind: "client" | "staff" | "system";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        kind === "staff"
          ? "bg-primary text-primary-foreground"
          : "bg-muted text-foreground",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/**
 * A button that asks before it acts (design system §4.9: destructive or
 * client-visible actions confirm in an alert dialog). `onConfirm` may return
 * a promise; the dialog closes when it settles.
 */
export function ConfirmAction({
  trigger,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
}: {
  trigger: React.ReactNode;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => unknown;
}) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            onClick={() => {
              setOpen(false);
              void onConfirm();
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
