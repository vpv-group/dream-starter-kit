"use client";

import type { ModWidgetProps } from "@acme/mod-kit/react";
import { Button } from "@acme/ui/button";
import { DashboardWidgetCard } from "@acme/ui/dashboard-widget";

import { useNotifications, useUnreadCount } from "../index";

/**
 * Dashboard widget: unread notification count. 2x1 adds the latest five,
 * unread ones in bold.
 */
export function NotificationsWidget({ size = "1x1" }: Partial<ModWidgetProps>) {
  const unread = useUnreadCount();
  const wide = size !== "1x1";

  return (
    <DashboardWidgetCard
      label="Notifications"
      value={unread === 0 ? "All caught up" : `${unread} unread`}
      action={
        <Button asChild size="sm" variant="outline">
          <a href="/a/notifications">Open</a>
        </Button>
      }
    >
      {wide ? <Latest /> : undefined}
    </DashboardWidgetCard>
  );
}

function Latest() {
  const feed = useNotifications();
  const items = (feed.data ?? []).slice(0, 5);
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {items.map((n) => (
        <li
          key={n.id}
          className={
            n.read_at
              ? "text-muted-foreground truncate"
              : "truncate font-medium"
          }
        >
          {n.title ?? n.body ?? n.type}
        </li>
      ))}
    </ul>
  );
}
