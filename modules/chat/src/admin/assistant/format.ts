import type { ThreadSummary } from "./api";

/** Pure helpers for the Conversations list (unit-tested). */

const DAY = 86_400_000;

/** Today / Yesterday / Previous 7 Days / Previous 30 Days / Older. */
export function groupThreads(
  threads: ThreadSummary[],
  now = new Date(),
): { label: string; threads: ThreadSummary[] }[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const t0 = start.getTime();
  const buckets: [string, (t: number) => boolean][] = [
    ["Today", (t) => t >= t0],
    ["Yesterday", (t) => t >= t0 - DAY],
    ["Previous 7 Days", (t) => t >= t0 - 7 * DAY],
    ["Previous 30 Days", (t) => t >= t0 - 30 * DAY],
    ["Older", () => true],
  ];
  const groups = new Map<string, ThreadSummary[]>();
  for (const thread of threads) {
    const t = new Date(thread.createdAt).getTime();
    const label = buckets.find(([, test]) => test(t))?.[0] ?? "Older";
    groups.set(label, [...(groups.get(label) ?? []), thread]);
  }
  return buckets
    .map(([label]) => ({ label, threads: groups.get(label) ?? [] }))
    .filter((g) => g.threads.length > 0);
}

/** "now", "5m", "2h", "3d", then a date. */
export function relativeTime(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
