"use client";

import { useState } from "react";
import { Eye } from "lucide-react";

import { useCurrentWorkspace, useSetWorkspaceView } from "@acme/app";
import { toast } from "@acme/ui/toast";

import { Button } from "~/components/ui/button";

/**
 * Shown on every app page while staff preview an account as its members see
 * it (docs/WORKSPACES.md → Previewing an account), with a way out.
 */
export function MemberPreviewBanner() {
  const view = useCurrentWorkspace();
  const setView = useSetWorkspaceView();
  const [busy, setBusy] = useState(false);
  if (!view.previewAsMember || !view.orgId) return null;

  async function exit() {
    setBusy(true);
    try {
      // Same workspace, staff view again.
      await setView(view.orgId, view.name ?? undefined, { preview: false });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't end the preview.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      className="bg-primary/10 text-foreground flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm lg:px-6"
    >
      <Eye className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        You&apos;re seeing <strong>{view.name}</strong> as its members see it.
        This preview is read-only.
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => void exit()}
      >
        Exit preview
      </Button>
    </div>
  );
}
