"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";

import type { BillingAccount } from "./account-switcher";
import { PROVIDED_BY_PREFIX } from "../provided-grant";

/** One grant as `GET /api/mod/billing/admin/grants` returns it. */
interface GrantRow {
  id: string;
  subject:
    | { kind: "user"; id: string; email: string | null }
    | { kind: "org"; id: string; name: string | null }
    | null;
  planName: string | null;
  status: string;
  endsAt: string | null;
  createdAt: string;
  note: string | null;
  providedBy: string | null;
}

interface GrantsResponse {
  grants: GrantRow[];
  total: number;
  matched: number;
  providers: { name: string; count: number }[];
  nextCursor: string | null;
}

const ALL = "__all";
const PAGE = 25;

function useGrants(providedBy: string, status: string, cursor: string) {
  return useQuery({
    queryKey: ["billing-admin-grants", providedBy, status, cursor],
    queryFn: async (): Promise<GrantsResponse> => {
      const qs = new URLSearchParams({ status, limit: String(PAGE) });
      if (providedBy !== ALL) qs.set("providedBy", providedBy);
      if (cursor !== "0") qs.set("cursor", cursor);
      const res = await fetch(`/api/mod/billing/admin/grants?${qs}`);
      const data = (await res.json().catch(() => ({}))) as GrantsResponse & {
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Could not load grants");
      return data;
    },
  });
}

const day = (iso: string) => new Date(iso).toLocaleDateString();

function subjectLabel(s: GrantRow["subject"]): string {
  if (!s) return "Unknown account";
  if (s.kind === "org") return s.name ?? "Workspace";
  return s.email ?? s.id;
}

/**
 * Staff: no-charge grants across every account, newest first. Filter by who
 * provides them (read from each grant's note) and by status; counts per
 * provider; a row opens that account's support view.
 */
export function GrantsList({
  onOpen,
}: {
  onOpen: (a: BillingAccount) => void;
}) {
  const [providedBy, setProvidedBy] = useState(ALL);
  const [status, setStatus] = useState<"active" | "all">("active");
  // Offsets of the pages walked so far (the last is the current page).
  const [cursors, setCursors] = useState<string[]>(["0"]);
  const cursor = cursors[cursors.length - 1] ?? "0";
  const grants = useGrants(providedBy, status, cursor);
  const data = grants.data;
  const resetPages = () => setCursors(["0"]);

  // Providers come from the response; keep a chosen one listed even when
  // it has no grants under the current status.
  const providers = data?.providers ?? [];
  const options =
    providedBy !== ALL && !providers.some((p) => p.name === providedBy)
      ? [...providers, { name: providedBy, count: 0 }]
      : providers;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="text-base">Granted plans</CardTitle>
          <CardDescription>
            Staff only. No-charge plans, newest first.
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select
            value={providedBy}
            onValueChange={(v) => {
              setProvidedBy(v);
              resetPages();
            }}
          >
            <SelectTrigger className="w-56" aria-label="Provided by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>
                All grants{data ? ` (${data.total})` : ""}
              </SelectItem>
              {options.map((p) => (
                <SelectItem key={p.name} value={p.name}>
                  {`${PROVIDED_BY_PREFIX}${p.name} (${p.count})`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v === "all" ? "all" : "active");
              resetPages();
            }}
          >
            <SelectTrigger className="w-36" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">In effect</SelectItem>
              <SelectItem value="all">All statuses</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {grants.isLoading ? (
          <p className="text-muted-foreground text-sm">Loading grants…</p>
        ) : grants.error ? (
          <p className="text-destructive text-sm">
            {grants.error instanceof Error
              ? grants.error.message
              : "Could not load grants"}
          </p>
        ) : !data || data.grants.length === 0 ? (
          <p className="text-muted-foreground text-sm">No grants.</p>
        ) : (
          <>
            <p
              className="text-muted-foreground text-sm"
              data-testid="grant-count"
            >
              {data.matched} grant{data.matched === 1 ? "" : "s"}
              {data.providers.length > 0
                ? ` · ${data.providers
                    .map((p) => `${p.name}: ${p.count}`)
                    .join(" · ")}`
                : ""}
            </p>
            <ul className="divide-border divide-y text-sm">
              {data.grants.map((g) => (
                <li
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="flex flex-col">
                    <span className="font-medium">
                      {subjectLabel(g.subject)}
                    </span>
                    <span className="text-muted-foreground">
                      {g.planName ?? "Plan"}
                      {" · "}
                      {g.endsAt ? `Until ${day(g.endsAt)}` : "No end date"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {g.status !== "active" ? (
                      <Badge variant="secondary">{g.status}</Badge>
                    ) : null}
                    {g.providedBy ? (
                      <Badge variant="outline">
                        {PROVIDED_BY_PREFIX}
                        {g.providedBy}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Staff grant</Badge>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!g.subject}
                      onClick={() => {
                        if (g.subject) {
                          onOpen(
                            g.subject.kind === "org"
                              ? { kind: "org", id: g.subject.id }
                              : { kind: "user", id: g.subject.id },
                          );
                        }
                      }}
                    >
                      Open
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            {cursors.length > 1 || data.nextCursor ? (
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={cursors.length <= 1}
                  onClick={() => setCursors((c) => c.slice(0, -1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!data.nextCursor}
                  onClick={() => {
                    const next = data.nextCursor;
                    if (next) setCursors((c) => [...c, next]);
                  }}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
