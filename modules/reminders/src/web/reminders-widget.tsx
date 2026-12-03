"use client";

import type { ModWidgetProps } from "@acme/mod-kit/react";
import { Button } from "@acme/ui/button";
import { DashboardWidgetCard } from "@acme/ui/dashboard-widget";

import { useReminders } from "../index";

const when = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * Dashboard widget: upcoming (pending) reminders. 1x1 shows the count; 2x1
 * adds the next three.
 */
export function RemindersWidget({ size = "1x1" }: Partial<ModWidgetProps>) {
  const reminders = useReminders();
  const pending = (reminders.data ?? [])
    .filter((r) => r.status === "pending")
    .sort((a, b) => a.due_at.localeCompare(b.due_at));

  return (
    <DashboardWidgetCard
      label="Reminders"
      value={
        reminders.isLoading
          ? "—"
          : pending.length === 0
            ? "Nothing scheduled"
            : `${pending.length} upcoming`
      }
      action={
        <Button asChild size="sm" variant="outline">
          <a href="/a/reminders">Open</a>
        </Button>
      }
    >
      {size !== "1x1" && pending.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm">
          {pending.slice(0, 3).map((r) => (
            <li key={r.id} className="text-muted-foreground">
              {when.format(new Date(r.due_at))}
            </li>
          ))}
        </ul>
      ) : undefined}
    </DashboardWidgetCard>
  );
}
