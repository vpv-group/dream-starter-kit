"use client";

import type { ModWidgetProps } from "@acme/mod-kit/react";
import { Button } from "@acme/ui/button";
import { DashboardWidgetCard } from "@acme/ui/dashboard-widget";

import { useChatThreads } from "../index";

/** Dashboard widget: recent chats. 1x1 shows the count; 2x1 the last three. */
export function ChatWidget({ size = "1x1" }: Partial<ModWidgetProps>) {
  const threads = useChatThreads();
  const recent = threads.data ?? [];
  const count = recent.length;

  return (
    <DashboardWidgetCard
      label="AI Chat"
      value={
        threads.isLoading
          ? "—"
          : count === 0
            ? "Start a chat"
            : `${count} thread${count === 1 ? "" : "s"}`
      }
      action={
        <Button asChild size="sm" variant="outline">
          <a href="/a/chat">Open</a>
        </Button>
      }
    >
      {size !== "1x1" && count > 0 ? (
        <ul className="flex flex-col gap-1 text-sm">
          {recent.slice(0, 3).map((t) => (
            <li key={t.id} className="truncate">
              <a className="hover:underline" href={`/a/chat/${t.id}`}>
                {t.title ?? "Untitled chat"}
              </a>
            </li>
          ))}
        </ul>
      ) : undefined}
    </DashboardWidgetCard>
  );
}
