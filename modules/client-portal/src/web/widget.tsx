"use client";

import Link from "next/link";
import { LifeBuoy } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@acme/ui/card";

import { useCases, usePortalMe } from "../hooks/use-portal";
import { PORTAL_PATHS } from "../paths";

/** Dashboard widget: the client's open tickets and what waits on them. */
export function ClientPortalWidget() {
  const me = usePortalMe().data;
  // Totals from the server, not the length of one page of rows.
  const open = useCases("open", "", 1);
  const waitingCases = useCases("waiting", "", 1);
  if (!me?.client) return null;
  const total = open.data?.total ?? 0;
  const waiting = waitingCases.data?.total ?? 0;
  return (
    <Link href={PORTAL_PATHS.tickets} className="block">
      <Card variant="framed" className="hover:ring-foreground/20 transition">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LifeBuoy className="size-4" />
            Support
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          <div className="text-2xl font-semibold tabular-nums">{total}</div>
          <div className="text-muted-foreground">
            open {total === 1 ? "ticket" : "tickets"}
            {waiting ? ` · ${waiting} waiting on you` : ""}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
