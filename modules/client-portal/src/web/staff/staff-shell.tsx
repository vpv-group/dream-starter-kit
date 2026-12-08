"use client";

import type * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, Settings } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Card, CardContent } from "@acme/ui/card";
import { Skeleton } from "@acme/ui/skeleton";

import { usePortalMe } from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { EmptyState, ErrorAlert } from "../components/primitives";
import { ADMIN_SETTINGS_HREF } from "../components/shell";

const TABS = [
  { href: PORTAL_PATHS.messages, label: "Messages" },
  { href: "/a/crm/cases", label: "Cases (CRM)" },
  { href: PORTAL_PATHS.staffQuotes, label: "Quotes" },
  { href: PORTAL_PATHS.access, label: "Access" },
] as const;

/**
 * The staff back office's tab bar. StaffShell draws it above each staff
 * tool; the staff Messages inbox (a shared client page) draws it too, so
 * the tabs stay put when staff move between Messages, Quotes and Access.
 */
export function StaffTabs() {
  const me = usePortalMe().data;
  const pathname = usePathname();
  // Detail pages (/a/portal/quotes/<id>) sit under their tab's path.
  const active = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
  const partner = !!me?.partner?.is_partner;

  return (
    <div className="flex items-end justify-between gap-4 border-b">
      <nav
        aria-label="Client portal staff"
        className="-mb-px flex min-w-0 gap-4 overflow-x-auto sm:gap-5"
      >
        {TABS.filter(
          // Partners: no client access settings.
          (t) => !(partner && t.href === PORTAL_PATHS.access),
        ).map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active(t.href) ? "page" : undefined}
            className={cn(
              "border-b-2 pb-2.5 text-sm font-medium whitespace-nowrap transition-colors",
              active(t.href)
                ? "border-foreground text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {partner ? null : (
        <Button variant="ghost" size="icon-sm" className="mb-1.5" asChild>
          <a href={ADMIN_SETTINGS_HREF} aria-label="Portal settings">
            <Settings />
          </a>
        </Button>
      )}
    </div>
  );
}

/** Staff-only frame for the portal's back office. RLS enforces the same. */
export function StaffShell({ children }: { children: React.ReactNode }) {
  const me = usePortalMe();

  return (
    <div className="@container/main mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-4 lg:px-6">
      {me.isPending ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : me.isError ? (
        // A failed load is not "you aren't staff": say what happened.
        <ErrorAlert
          title="We couldn't load the client portal."
          error={me.error}
          onRetry={() => void me.refetch()}
        />
      ) : !me.data.is_staff ? (
        <Card variant="framed" className="mx-auto w-full max-w-xl">
          <CardContent>
            <EmptyState
              icon={Lock}
              title="Staff only"
              description="This part of the client portal is for your team."
            >
              <Button variant="outline" asChild>
                <Link href={PORTAL_PATHS.home}>Go to the portal</Link>
              </Button>
            </EmptyState>
          </CardContent>
        </Card>
      ) : (
        <>
          <StaffTabs />
          {children}
        </>
      )}
    </div>
  );
}
