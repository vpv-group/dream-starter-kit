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
  const setView = React.useCallback(
    async (orgId: string | null) => {
      const res = await fetch("/api/workspaces/view", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? "Couldn't switch.");
      }
      await queryClient.invalidateQueries();
      router.refresh();
    },
    [router, queryClient],
  );
  return (
    <WorkspaceViewProvider value={value} setView={setView}>
      {children}
    </WorkspaceViewProvider>
  );
}
