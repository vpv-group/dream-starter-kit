"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import type { WorkspaceView } from "@acme/app";
import { WorkspaceViewProvider } from "@acme/app";

/**
 * Wires the staff workspace view into the app shell: the server-validated
 * value from the `view_org` cookie, and a setter that stores the new scope
 * (POST /api/workspaces/view) and re-renders server components.
 */
export function WorkspaceViewClientProvider({
  value,
  children,
}: {
  value: WorkspaceView;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  // The scope just picked, shown until the server-rendered value changes (a
  // refresh can take seconds on a cold server). `from` is the server value it
  // was picked over: once that changes, the server has answered.
  const [pending, setPending] = React.useState<{
    view: WorkspaceView;
    from: string | null;
  } | null>(null);
  const shown = pending?.from === value.orgId ? pending.view : value;

  const setView = React.useCallback(
    async (orgId: string | null, name?: string) => {
      setPending({
        view: {
          orgId,
          name: orgId ? (name ?? null) : null,
          isStaffView: orgId !== null,
        },
        from: value.orgId,
      });
      const res = await fetch("/api/workspaces/view", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId }),
      });
      if (!res.ok) {
        setPending(null);
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? "Couldn't switch.");
      }
      // Module data refetches under the new scope; the shell re-renders.
      void queryClient.invalidateQueries();
      router.refresh();
    },
    [router, queryClient, value.orgId],
  );
  return (
    <WorkspaceViewProvider value={shown} setView={setView}>
      {children}
    </WorkspaceViewProvider>
  );
}
