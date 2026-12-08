"use client";

import type { LucideIcon } from "lucide-react";
import type * as React from "react";
import {
  Building2,
  CalendarDays,
  CircleCheck,
  CircleDollarSign,
  LifeBuoy,
  RotateCw,
  StickyNote,
  TriangleAlert,
  User,
  UserPlus,
} from "lucide-react";

import type { Tone } from "@acme/ui/status-dot";
import { cn } from "@acme/ui";
import { Alert, AlertDescription, AlertTitle } from "@acme/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { StatusDot, toneBadgeVariant, TONES } from "@acme/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@acme/ui/tooltip";

import type { Member } from "../../hooks/use-crm";
import type { CrmObjectKey } from "../../registry";
import { initials } from "../../data/format";
import { memberName, messageOf } from "../../hooks/use-crm";

export const OBJECT_ICONS: Record<CrmObjectKey, LucideIcon> = {
  account: Building2,
  contact: User,
  lead: UserPlus,
  opportunity: CircleDollarSign,
  case: LifeBuoy,
  task: CircleCheck,
  event: CalendarDays,
  note: StickyNote,
};

export function asTone(value: string | null | undefined): Tone {
  return (TONES as readonly string[]).includes(value ?? "")
    ? (value as Tone)
    : "neutral";
}

/** `size-8 rounded-full border bg-card` chip holding a `size-4` icon. */
export function IconChip({
  icon: Icon,
  className,
  size = "md",
}: {
  icon: LucideIcon;
  className?: string;
  size?: "md" | "lg";
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-card text-foreground grid shrink-0 place-items-center rounded-full border",
        size === "lg" ? "size-10" : "size-8",
        className,
      )}
    >
      <Icon className={size === "lg" ? "size-5" : "size-4"} />
    </span>
  );
}

/** A picklist value as a tone badge (or a dot + label in tables). */
export function ToneBadge({
  tone,
  children,
  dot = false,
  className,
}: {
  tone: string | null | undefined;
  children: React.ReactNode;
  dot?: boolean;
  className?: string;
}) {
  const t = asTone(tone);
  if (dot) {
    return (
      <span className={cn("inline-flex items-center gap-2", className)}>
        <StatusDot tone={t} />
        {children}
      </span>
    );
  }
  return (
    <Badge
      variant={t === "neutral" ? "outline" : toneBadgeVariant(t)}
      className={cn("h-5 rounded-full", className)}
    >
      {children}
    </Badge>
  );
}

export function PersonAvatar({
  name,
  src,
  size = "sm",
  className,
}: {
  name: string | null | undefined;
  src?: string | null;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const cls =
    size === "xs"
      ? "size-5 text-[9px]"
      : size === "sm"
        ? "size-6 text-[10px]"
        : "size-8 text-xs";
  return (
    <Avatar className={cn(cls, className)}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback className="bg-muted font-medium">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}

export function OwnerCell({
  member,
  avatarOnly = false,
}: {
  member: Member | undefined;
  avatarOnly?: boolean;
}) {
  if (!member) return <span className="text-muted-foreground">—</span>;
  const name = memberName(member);
  if (avatarOnly) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span>
            <PersonAvatar name={name} src={member.avatar_url} />
          </span>
        </TooltipTrigger>
        <TooltipContent>{name}</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <PersonAvatar name={name} src={member.avatar_url} />
      <span className="truncate">{name}</span>
    </span>
  );
}

export function PageHeader({
  icon,
  eyebrow,
  title,
  description,
  actions,
  titleSlot,
}: {
  icon?: LucideIcon;
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  titleSlot?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        {icon ? <IconChip icon={icon} size="lg" /> : null}
        <div className="min-w-0">
          {eyebrow ? (
            <div className="text-muted-foreground text-xs">{eyebrow}</div>
          ) : null}
          {titleSlot ?? (
            <h1 className="truncate text-2xl font-semibold tracking-tight">
              {title}
            </h1>
          )}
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

export function KpiTile({
  title,
  icon,
  value,
  delta,
  footer,
  onClick,
}: {
  title: string;
  icon: LucideIcon;
  value: React.ReactNode;
  delta?: number | null;
  footer?: React.ReactNode;
  onClick?: () => void;
}) {
  const body = (
    <Card
      variant="framed"
      className={cn(
        "h-full",
        onClick && "hover:ring-foreground/20 cursor-pointer transition",
      )}
    >
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardAction>
          <IconChip icon={icon} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col justify-center gap-1">
        <div className="text-3xl font-semibold tracking-tight tabular-nums">
          {value}
        </div>
        {delta !== undefined || footer ? (
          <div className="text-muted-foreground text-sm">
            {delta !== undefined && delta !== null ? (
              <>
                <span
                  className={delta >= 0 ? "text-success" : "text-destructive"}
                >
                  {`${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta).toFixed(1)}%`}
                </span>{" "}
                from last period
              </>
            ) : (
              footer
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="text-left">
      {body}
    </button>
  ) : (
    body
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
    <Alert variant="destructive" className="flex items-start gap-3">
      <TriangleAlert className="size-4" />
      <div className="flex-1">
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>
          {messageOf(error)} Your data is safe.
        </AlertDescription>
      </div>
      {onRetry ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RotateCw />
          Retry
        </Button>
      ) : null}
    </Alert>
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
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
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

/** A section heading bar inside forms and detail panels. */
export function SectionBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-muted/50 rounded-md px-3 py-1.5 text-sm font-semibold">
      {children}
    </div>
  );
}
