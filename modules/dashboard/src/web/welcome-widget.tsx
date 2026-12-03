"use client";

import Link from "next/link";

import type { ModWidgetProps } from "@acme/mod-kit/react";
import { Button } from "@acme/ui/button";
import { DashboardWidgetCard } from "@acme/ui/dashboard-widget";

/** The dashboard module's own widget: a short welcome with a way out to content. */
export function WelcomeWidget({ size }: ModWidgetProps) {
  return (
    <DashboardWidgetCard label="Welcome" className="h-full">
      <p className="text-muted-foreground text-sm">
        {size === "1x1"
          ? "Your home page. Customize it with widgets from your modules."
          : "This is your home page. Use Customize to choose which widgets you see, how big they are and in what order. Public content (posts, events, pages) lives on the public site."}
      </p>
      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        <Button asChild size="sm" variant="outline">
          <Link href="/posts">Browse posts</Link>
        </Button>
      </div>
    </DashboardWidgetCard>
  );
}
