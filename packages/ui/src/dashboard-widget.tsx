import type * as React from "react";

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./card";
import { cn } from "./index";

/**
 * The frame for a member dashboard widget (kit 2.13, docs/DESIGN-SYSTEM.md →
 * Dashboard widgets). It fills its grid cell, so widgets look the same at
 * 1x1, 2x1 and 2x2: a quiet label, an optional headline value, an optional
 * action (an Open link), then the body, which scrolls inside the cell
 * instead of growing it.
 */
export function DashboardWidgetCard({
  label,
  value,
  action,
  children,
  className,
}: {
  /** What the widget is: "Reminders". */
  label: React.ReactNode;
  /** The headline: "3 upcoming". */
  value?: React.ReactNode;
  /** Usually one small link button. */
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("h-full min-h-0 gap-3 overflow-hidden", className)}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        {value !== undefined ? (
          <CardTitle className="text-xl tabular-nums">{value}</CardTitle>
        ) : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      {children !== undefined ? (
        <CardContent className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </CardContent>
      ) : null}
    </Card>
  );
}
