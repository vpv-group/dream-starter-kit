"use client";

import { useEffect, useState } from "react";

import type { StageInfo } from "~/lib/mod/ops-core";
import type { OutdatedState, UpdateOp } from "~/lib/mod/outdated-core";
import type { PrProgress } from "~/lib/mod/update-progress";

/**
 * One poll of /api/modules/outdated shared by the bar above /admin and the
 * Updates widget on Home, so both always say the same thing. Every 15
 * seconds while an update is moving, every minute otherwise.
 */

export type UpdatesStatus = OutdatedState & {
  githubConnected: boolean;
  ops: UpdateOp[];
  progress: PrProgress[];
  autoFinish: boolean;
  aiKey: "present" | "missing" | "unknown";
};

/** One line of the widget: something available, queued or under way. */
export interface UpdateItem {
  key: string;
  label: string;
  /** The open PR's progress, once there is one. */
  progress: PrProgress | null;
  status:
    | StageInfo
    | { stage: "available" | "queued"; label: string; detail: string | null };
}

const ACTIVE_MS = 15_000;
const IDLE_MS = 60_000;

let cached: { at: number; data: UpdatesStatus | null } | null = null;
let inflight: Promise<UpdatesStatus | null> | null = null;
const listeners = new Set<(d: UpdatesStatus | null) => void>();
/** Set by a click: poll fast until the update shows up as moving. */
let startedAt = 0;

async function fetchStatus(): Promise<UpdatesStatus | null> {
  try {
    const res = await fetch("/api/modules/outdated", { cache: "no-store" });
    if (!res.ok) return null;
    // Older servers (a deploy in progress) and tests send fewer fields.
    const raw = (await res.json()) as Partial<UpdatesStatus>;
    return {
      kit: raw.kit ?? null,
      modules: raw.modules ?? [],
      running: raw.running ?? false,
      githubConnected: raw.githubConnected ?? false,
      ops: raw.ops ?? [],
      progress: raw.progress ?? [],
      autoFinish: raw.autoFinish ?? false,
      aiKey: raw.aiKey ?? "unknown",
    };
  } catch {
    return null;
  }
}

export function isMoving(d: UpdatesStatus | null): boolean {
  if (!d) return false;
  if (d.running || Date.now() - startedAt < 5 * 60_000) return true;
  return d.progress.some((p) =>
    ["checks", "finishing", "merging", "preparing"].includes(p.status.stage),
  );
}

export async function refreshUpdatesStatus(
  force = false,
): Promise<UpdatesStatus | null> {
  const ttl = isMoving(cached?.data ?? null) ? ACTIVE_MS : IDLE_MS;
  if (!force && cached && Date.now() - cached.at < ttl) return cached.data;
  inflight ??= fetchStatus().finally(() => {
    inflight = null;
  });
  const data = await inflight;
  cached = { at: Date.now(), data };
  for (const l of listeners) l(data);
  return data;
}

/** A click started something: refresh now and keep polling fast. */
export function markUpdatesStarted(): void {
  startedAt = Date.now();
  void refreshUpdatesStatus(true);
}

export function useUpdatesStatus(): UpdatesStatus | null {
  const [data, setData] = useState<UpdatesStatus | null>(
    () => cached?.data ?? null,
  );
  useEffect(() => {
    listeners.add(setData);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      void refreshUpdatesStatus().then((d) => {
        timer = setTimeout(tick, isMoving(d) ? ACTIVE_MS : IDLE_MS);
      });
    };
    tick();
    return () => {
      listeners.delete(setData);
      if (timer) clearTimeout(timer);
    };
  }, []);
  return data;
}

/** What's available or under way, kit first, in plain words. */
export function updateItems(d: UpdatesStatus): UpdateItem[] {
  const byPr = new Map(d.progress.map((p) => [p.number, p]));
  const items: UpdateItem[] = [];
  const add = (
    key: string,
    label: string,
    pr: { number: number } | null,
    note: string | null,
  ) => {
    const progress = pr ? (byPr.get(pr.number) ?? null) : null;
    items.push({
      key,
      label,
      progress,
      status: progress
        ? progress.status
        : d.running || Date.now() - startedAt < 5 * 60_000
          ? { stage: "queued", label: "Queued", detail: note }
          : { stage: "available", label: "Available", detail: note },
    });
  };
  if (d.kit) {
    add("kit", `Dream Starter Kit ${d.kit.from} → ${d.kit.to}`, d.kit.pr, null);
  }
  for (const m of d.modules) {
    add(
      m.slug,
      `${m.name} ${m.from} → ${m.to}`,
      m.pr,
      m.needsKit
        ? "after the kit update"
        : m.waitsFor.length > 0
          ? `after ${m.waitsFor.join(" and ")}`
          : null,
    );
  }
  // Open update PRs the catalog doesn't list (an install, a removal).
  const shown = new Set(items.map((i) => i.progress?.number));
  for (const p of d.progress) {
    if (!shown.has(p.number)) {
      items.push({
        key: `pr-${p.number}`,
        label: p.title,
        progress: p,
        status: p.status,
      });
    }
  }
  return items;
}

export type UpdatesSummary =
  "question" | "attention" | "ready" | "moving" | "available" | "none";

/** The one thing the bar above /admin leads with. */
export function summarize(items: UpdateItem[]): UpdatesSummary {
  const stages = new Set(items.map((i) => i.status.stage));
  if (stages.has("question")) return "question";
  if (stages.has("attention")) return "attention";
  if (stages.has("ready")) return "ready";
  if (
    ["checks", "finishing", "merging", "preparing", "queued"].some((s) =>
      stages.has(s as never),
    )
  ) {
    return "moving";
  }
  return items.length > 0 ? "available" : "none";
}

export async function postOp(body: Record<string, unknown>): Promise<void> {
  const res = await fetch("/api/modules/ops", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      json.error ?? "We couldn't start that just now. Try again in a minute.",
    );
  }
}
