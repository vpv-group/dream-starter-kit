import type { Payload } from "payload";
import { describe, expect, it, vi } from "vitest";

import { jobErrorSummary, requeueArgs, retryJobs } from "./jobs";

describe("requeueArgs", () => {
  it("re-queues a failed task with its input and queue", () => {
    expect(
      requeueArgs({
        id: 1,
        hasError: true,
        taskSlug: "dispatch-notifications",
        input: { limit: 5 },
        queue: "minute",
      }),
    ).toEqual({
      task: "dispatch-notifications",
      input: { limit: 5 },
      queue: "minute",
    });
  });

  it("prefers the workflow when the job is one", () => {
    expect(
      requeueArgs({
        id: 1,
        hasError: true,
        taskSlug: "step",
        workflowSlug: "publish",
        input: null,
      }),
    ).toEqual({ workflow: "publish", input: {}, queue: undefined });
  });

  it("skips jobs that haven't failed", () => {
    expect(requeueArgs({ id: 1, hasError: false, taskSlug: "x" })).toBeNull();
  });
});

describe("retryJobs", () => {
  it("queues a copy of each failed job and removes the failed one", async () => {
    const queue = vi.fn(() => Promise.resolve({}));
    const del = vi.fn(() => Promise.resolve({}));
    const payload = {
      find: vi.fn(() =>
        Promise.resolve({
          docs: [
            { id: 1, hasError: true, taskSlug: "a", input: {} },
            { id: 2, hasError: false, taskSlug: "b", input: {} },
          ],
        }),
      ),
      jobs: { queue },
      delete: del,
    } as unknown as Payload;

    await expect(retryJobs(payload, [1, 2])).resolves.toEqual({
      retried: 1,
      skipped: 1,
    });
    expect(queue).toHaveBeenCalledWith({
      task: "a",
      input: {},
      queue: undefined,
    });
    expect(del).toHaveBeenCalledWith(
      expect.objectContaining({ collection: "payload-jobs", id: 1 }),
    );
  });
});

describe("jobErrorSummary", () => {
  it("shows the message on one line, shortened", () => {
    expect(jobErrorSummary({ message: "push failed:\n  timeout" })).toBe(
      "push failed: timeout",
    );
    expect(jobErrorSummary("x".repeat(200), 10)).toBe(`${"x".repeat(9)}…`);
    expect(jobErrorSummary(null)).toBe("");
    expect(jobErrorSummary({})).toBe("");
    expect(jobErrorSummary({ code: 1 })).toBe('{"code":1}');
  });
});
