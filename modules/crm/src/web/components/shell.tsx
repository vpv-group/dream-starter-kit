"use client";

import type * as React from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Briefcase, Lock, Plus, Search, Settings } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Card, CardContent } from "@acme/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@acme/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@acme/ui/dialog";
import { Kbd } from "@acme/ui/kbd";
import { Skeleton } from "@acme/ui/skeleton";
import { TooltipProvider } from "@acme/ui/tooltip";

import type { CrmObjectKey } from "../../registry";
import {
  CRM_ADMIN_SETTINGS_HREF,
  messageOf,
  useGlobalSearch,
  useWorkspaceStatus,
} from "../../hooks/use-crm";
import { usePartnersInfo } from "../../hooks/use-partners";
import { CRM_OBJECTS, listHref, recordHref, tabObjects } from "../../registry";
import { EmptyState, OBJECT_ICONS, ToneBadge } from "./primitives";
import { RecordFormDialog } from "./record-form";

const TABS = [
  { href: "/a/crm", label: "Home" },
  ...tabObjects().map((o) => ({ href: listHref(o.key), label: o.plural })),
];

/**
 * Every CRM page renders inside this: the object tab bar, ⌘K search and the
 * access gate. The CRM opens in the active workspace (Teams/Both mode) or as
 * the user's personal CRM, created on first visit.
 */
export function CrmShell({ children }: { children: React.ReactNode }) {
  const status = useWorkspaceStatus();
  return (
    <TooltipProvider delayDuration={300}>
      <div className="@container/main flex w-full flex-col gap-6 px-4 py-4 lg:px-6">
        {status.isLoading ? (
          <ShellSkeleton />
        ) : status.isError ? (
          <NoAccess
            title="The CRM couldn't open"
            body={messageOf(status.error)}
          />
        ) : !status.data?.role ? (
          <NoAccess
            title="You don't have access to this CRM"
            body="Switch to a workspace you belong to, or use your personal CRM."
          />
        ) : (
          <>
            <CrmTabs
              isAdmin={status.data.role === "admin"}
              isPartner={status.data.role === "partner"}
            />
            {children}
          </>
        )}
      </div>
    </TooltipProvider>
  );
}

function ShellSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-96" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

function NoAccess({ title, body }: { title: string; body: string }) {
  return (
    <Card variant="framed" className="mx-auto w-full max-w-xl">
      <CardContent>
        <EmptyState icon={Lock} title={title} description={body} />
      </CardContent>
    </Card>
  );
}

function CrmTabs({
  isAdmin,
  isPartner,
}: {
  isAdmin: boolean;
  isPartner: boolean;
}) {
  const pathname = usePathname();
  const status = useWorkspaceStatus();
  const partners = usePartnersInfo();
  // Partner users (CRM 1.7): no leads; their own Partner page. Staff who
  // manage partners get the Partners page.
  const tabs = [
    ...TABS.filter((t) => !(isPartner && t.href === listHref("lead"))),
    ...(isPartner
      ? [{ href: "/a/crm/partner", label: "Partner" }]
      : partners.data?.canManage
        ? [{ href: "/a/crm/partner", label: "Partners" }]
        : []),
  ];
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const active = (href: string) =>
    href === "/a/crm"
      ? pathname === "/a/crm"
      : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <div className="flex items-end justify-between gap-4 border-b">
      <nav
        aria-label="CRM"
        className="-mb-px flex min-w-0 gap-5 overflow-x-auto"
      >
        {tabs.map((t) => (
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
      <div className="flex shrink-0 items-center gap-2 pb-2">
        <Button
          variant="outline"
          size="sm"
          className="text-muted-foreground w-44 justify-start gap-2 font-normal lg:w-64"
          onClick={() => setSearchOpen(true)}
        >
          <Search className="size-3.5" />
          <span className="flex-1 truncate text-left">Search CRM…</span>
          <Kbd>⌘K</Kbd>
        </Button>
        {isAdmin ? (
          <Button variant="ghost" size="icon" className="size-8" asChild>
            <Link
              href={
                status.data?.company
                  ? CRM_ADMIN_SETTINGS_HREF
                  : "/a/crm/settings"
              }
              aria-label="CRM settings"
            >
              <Settings className="size-4" />
            </Link>
          </Button>
        ) : null}
      </div>
      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// ⌘K
// ---------------------------------------------------------------------------

export function CommandSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [create, setCreate] = useState<CrmObjectKey | null>(null);
  const results = useGlobalSearch(q);
  const go = (href: string) => {
    onOpenChange(false);
    setQ("");
    router.push(href);
  };
  const groups = (
    ["account", "contact", "lead", "opportunity", "case"] as const
  ).map((o) => ({
    object: o,
    hits: (results.data ?? []).filter((h) => h.object === o),
  }));
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="overflow-hidden p-0 sm:max-w-xl"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">Search the CRM</DialogTitle>
          <Command
            shouldFilter={false}
            className="[&_[cmdk-input-wrapper]]:h-12"
          >
            <CommandInput
              placeholder="Search accounts, contacts, leads, opportunities…"
              value={q}
              onValueChange={setQ}
            />
            <CommandList>
              {q.trim().length >= 2 ? (
                <CommandEmpty>
                  {results.isFetching ? "Searching…" : `No results for "${q}".`}
                </CommandEmpty>
              ) : null}
              {groups.map(({ object, hits }) =>
                hits.length > 0 ? (
                  <CommandGroup
                    key={object}
                    heading={CRM_OBJECTS[object].plural}
                  >
                    {hits.map((h) => {
                      const Icon = OBJECT_ICONS[object];
                      return (
                        <CommandItem
                          key={h.id}
                          value={`${object}:${h.id}`}
                          onSelect={() => go(recordHref(object, h.id))}
                        >
                          <Icon className="text-muted-foreground size-4" />
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate font-medium">
                              {h.title}
                            </span>
                            {h.subtitle ? (
                              <span className="text-muted-foreground truncate text-xs">
                                {h.subtitle}
                              </span>
                            ) : null}
                          </div>
                          {h.badge ? (
                            <ToneBadge tone="info">{h.badge}</ToneBadge>
                          ) : null}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ) : null,
              )}
              {q.trim().length < 2 ? (
                <>
                  <CommandGroup heading="Go to">
                    {TABS.map((t) => (
                      <CommandItem
                        key={t.href}
                        value={`go ${t.label}`}
                        onSelect={() => go(t.href)}
                      >
                        <Briefcase className="text-muted-foreground size-4" />
                        {t.label}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                  <CommandSeparator />
                  <CommandGroup heading="Create">
                    {(
                      [
                        "lead",
                        "account",
                        "contact",
                        "opportunity",
                        "case",
                        "task",
                      ] as const
                    ).map((o) => (
                      <CommandItem
                        key={o}
                        value={`new ${o}`}
                        onSelect={() => {
                          onOpenChange(false);
                          setCreate(o);
                        }}
                      >
                        <Plus className="text-muted-foreground size-4" />
                        New {CRM_OBJECTS[o].label}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              ) : null}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
      {create ? (
        <RecordFormDialog
          object={create}
          open
          onOpenChange={(o) => !o && setCreate(null)}
          onSaved={(row) => router.push(recordHref(create, row.id))}
        />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// First run
// ---------------------------------------------------------------------------
