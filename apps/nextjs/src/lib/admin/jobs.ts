import type { Payload } from "payload";

/**
 * System → Background Jobs → **Retry** (PLAN §11.25, W33). Payload doesn't
 * re-run a job whose retries are used up, so a retry queues a fresh copy of
 * it (same task or workflow, input and queue: Payload's full retry count
 * again) and removes the failed one. The next jobs run (every minute, via
 * Supabase Cron) picks it up.
 *
 * Only jobs that failed are retried; anything else is skipped. The caller
 * checks the person is an admin (the collection itself is read-only).
 */
export interface FailedJob {
  id: string | number;
  hasError?: boolean | null;
  taskSlug?: string | null;
  workflowSlug?: string | null;
  input?: unknown;
  queue?: string | null;
}

export interface RetryResult {
  retried: number;
  skipped: number;
}

/** What to queue for a failed job, or null when it can't be re-queued. */
export function requeueArgs(job: FailedJob): {
  task?: string;
  workflow?: string;
  input: Record<string, unknown>;
  queue?: string;
} | null {
  if (!job.hasError) return null;
  const input =
    job.input && typeof job.input === "object"
      ? (job.input as Record<string, unknown>)
      : {};
  const queue = job.queue ?? undefined;
  if (job.workflowSlug) return { workflow: job.workflowSlug, input, queue };
  if (job.taskSlug) return { task: job.taskSlug, input, queue };
  return null;
}

export async function retryJobs(
  payload: Payload,
  ids: (string | number)[],
): Promise<RetryResult> {
  const { docs } = await payload.find({
    collection: "payload-jobs",
    where: { id: { in: ids } },
    depth: 0,
    limit: ids.length,
    pagination: false,
    overrideAccess: true,
  });
  let retried = 0;
  for (const job of docs as FailedJob[]) {
    const args = requeueArgs(job);
    if (!args) continue;
    // The task and workflow slugs come from the job itself, so they exist in
    // this config; Payload's types only list them statically.
    await (payload.jobs.queue as (a: typeof args) => Promise<unknown>)(args);
    await payload.delete({
      collection: "payload-jobs",
      id: job.id,
      overrideAccess: true,
    });
    retried += 1;
  }
  return { retried, skipped: ids.length - retried };
}

/**
 * Background Jobs → **Error** column (W33): the failed job's message on one
 * line, shortened. Payload stores the error as JSON (`{ message, ... }` or a
 * string). Empty for a job that hasn't failed.
 */
export function jobErrorSummary(error: unknown, max = 120): string {
  let text = "";
  if (typeof error === "string") text = error;
  else if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    text =
      typeof message === "string"
        ? message
        : JSON.stringify(error) === "{}"
          ? ""
          : JSON.stringify(error);
  }
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
