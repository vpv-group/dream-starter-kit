"use client";

import { useState } from "react";
import { Button, Link, toast } from "@payloadcms/ui";

import {
  markUpdatesStarted,
  postOp,
  summarize,
  updateItems,
  useUpdatesStatus,
} from "../updates/updates-status";
import { UpdatesStatusList } from "../updates/UpdatesStatusList";
import { WidgetFrame } from "./Widget";

import "../updates/updates.css";

/**
 * Home → Updates: shown only while the kit or a module has an update or
 * one is under way (empty, it hides itself; still listed in edit mode).
 * Update all starts them one at a time, the kit first; each row then shows
 * its progress, and the one thing to click when the owner is needed.
 */
export function UpdatesWidgetClient() {
  const data = useUpdatesStatus();
  const [busy, setBusy] = useState(false);
  const items = data ? updateItems(data) : [];
  if (!data || items.length === 0) {
    return <div className="kit-updates-widget--idle" />;
  }
  const summary = summarize(items);
  const ready = items.filter((i) => i.status.stage === "ready" && i.progress);

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await fn();
      markUpdatesStarted();
      toast.success(done);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const aside = !data.githubConnected ? (
    <Link href="/admin/connections#github" prefetch={false}>
      Connect GitHub to update
    </Link>
  ) : ready.length > 0 ? (
    <Button
      disabled={busy}
      margin={false}
      onClick={() =>
        void run(async () => {
          for (const i of ready) {
            await postOp({ op: "merge", pr: i.progress?.number });
          }
        }, "Merging the updates, one at a time.")
      }
      size="small"
    >
      <span aria-hidden className="kit-dot kit-dot--success" /> Merge updates
    </Button>
  ) : summary === "available" && data.ops.length > 0 ? (
    <Button
      disabled={busy}
      margin={false}
      onClick={() =>
        void run(async () => {
          for (const op of data.ops) await postOp(op as never);
        }, "Updates started: the kit first, then each module in turn.")
      }
      size="small"
    >
      {items.length === 1 ? "Update" : "Update all"}
    </Button>
  ) : (
    <Link href="/admin/updates" prefetch={false}>
      All updates
    </Link>
  );

  return (
    <WidgetFrame aside={aside} className="kit-updates-widget" title="Updates">
      <UpdatesStatusList data={data} items={items} />
    </WidgetFrame>
  );
}
