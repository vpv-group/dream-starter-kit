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
  // was picked over (workspace and preview flag, see viewKey): once that
  // changes, the server has answered.
  const [pending, setPending] = React.useState<{
    view: WorkspaceView;
    from: string;
  } | null>(null);
  const serverKey = viewKey(value);
  const shown = pending?.from === serverKey ? pending.view : value;

  const setView = React.useCallback(
    async (
      orgId: string | null,
      name?: string,
      opts?: { preview?: boolean },
    ) => {
      const preview = opts?.preview === true && orgId !== null;
      setPending({
        view: {
          orgId,
          name: orgId ? (name ?? null) : null,
          isStaffView: orgId !== null,
          previewAsMember: preview,
        },
        from: serverKey,
      });
      const res = await fetch("/api/workspaces/view", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId, preview }),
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
    [router, queryClient, serverKey],
  );
  return (
    <WorkspaceViewProvider value={shown} setView={setView}>
      {children}
    </WorkspaceViewProvider>
  );
}

/** What the server has answered: the workspace and whether it's a preview. */
function viewKey(view: WorkspaceView): string {
  return `${view.orgId ?? ""}|${view.previewAsMember ? "preview" : ""}`;
}
