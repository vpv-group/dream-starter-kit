"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  PopupList,
  toast,
  useAuth,
  useConfig,
  useDocumentInfo,
  useSelection,
} from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

function useRetry() {
  const { user } = useAuth<{ roles?: string[] | null }>();
  const admin = (user?.roles ?? []).includes("admin");
  const [busy, setBusy] = useState(false);
  const retry = async (ids: (string | number)[]): Promise<boolean> => {
    if (ids.length === 0) return false;
    setBusy(true);
    try {
      const res = await fetch("/api/cms/jobs/retry", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        retried?: number;
        skipped?: number;
      };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      const n = data.retried ?? 0;
      const skipped = data.skipped ?? 0;
      toast.success(
        `${n === 1 ? "Job" : `${n} jobs`} queued again.${
          skipped > 0
            ? ` ${skipped} skipped: only failed jobs can be retried.`
            : ""
        }`,
      );
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { admin, busy, retry };
}

/**
 * A failed job's page → **Retry** (`beforeDocumentControls`): queues a fresh
 * copy and removes this one, then returns to the list.
 */
export function RetryJobButton() {
  const { admin, busy, retry } = useRetry();
  const { id, savedDocumentData } = useDocumentInfo();
  const router = useRouter();
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const failed = Boolean(
    (savedDocumentData as { hasError?: boolean } | undefined)?.hasError,
  );
  if (!admin || id == null || !failed) return null;
  return (
    <Button
      buttonStyle="primary"
      disabled={busy}
      margin={false}
      onClick={() =>
        void retry([id]).then((ok) => {
          if (ok) {
            router.push(
              formatAdminURL({ adminRoute, path: "/collections/payload-jobs" }),
            );
          }
        })
      }
      size="medium"
    >
      Retry
    </Button>
  );
}

/** Background Jobs list ⋯ → **Retry Selected** (`listMenuItems`). */
export function RetrySelectedJobs() {
  const { admin, busy, retry } = useRetry();
  const { count, getSelectedIds } = useSelection();
  const router = useRouter();
  if (!admin) return null;
  return (
    <PopupList.Button
      disabled={count === 0 || busy}
      onClick={() =>
        void retry(getSelectedIds()).then((ok) => {
          if (ok) router.refresh();
        })
      }
    >
      Retry Selected
    </PopupList.Button>
  );
}
