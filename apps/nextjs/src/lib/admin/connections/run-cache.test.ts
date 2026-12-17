import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConnectionCard } from "./types";
import { createRunCache } from "./run-cache";
import { connectionAlerts } from "./types";

const MINUTE = 60_000;

/** A run that finishes when the test says so. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeCache<T = string>() {
  return createRunCache<T>({
    freshMs: MINUTE,
    maxAgeMs: 5 * MINUTE,
    joinMs: 1_000,
    maxRunMs: 30_000,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("latest (the admin alerts)", () => {
  it("waits for the first run, so the first page already has its result", async () => {
    const cache = makeCache();
    const compute = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 800));
      return "first";
    });
    const result = cache.latest(compute, { waitMs: 2_500 });
    await vi.advanceTimersByTimeAsync(800);
    expect(await result).toBe("first");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("Home's alerts appear after the first run", async () => {
    const cache = makeCache<ConnectionCard[]>();
    const missing = {
      id: "supabase",
      name: "Supabase",
      category: "platform",
      required: true,
      uses: "The database",
      status: "not-connected",
      detail: null,
    } as ConnectionCard;
    const cards = await cache.latest(() => Promise.resolve([missing]), {
      waitMs: 2_500,
    });
    expect(connectionAlerts(cards ?? [], "production")).toMatchObject([
      { id: "connection-supabase", severity: "critical" },
    ]);
  });

  it("gives up after waitMs, keeps the run alive, and has it next time", async () => {
    const cache = makeCache();
    const run = deferred<string>();
    const keepAlive = vi.fn();
    const compute = vi.fn(() => run.promise);

    const first = cache.latest(compute, { waitMs: 2_500, keepAlive });
    await vi.advanceTimersByTimeAsync(2_500);
    expect(await first).toBeNull();
    // The run is handed over to finish after the response.
    expect(keepAlive).toHaveBeenCalledTimes(1);

    // A second page while it is still running joins it (no second run).
    const second = cache.latest(compute, { waitMs: 100, keepAlive });
    await vi.advanceTimersByTimeAsync(100);
    expect(await second).toBeNull();
    expect(compute).toHaveBeenCalledTimes(1);
    expect(keepAlive).toHaveBeenCalledTimes(1);

    run.resolve("slow");
    await keepAlive.mock.calls[0]?.[0];
    expect(await cache.latest(compute, { waitMs: 0 })).toBe("slow");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("serves a run up to a minute old without running again", async () => {
    const cache = makeCache();
    const compute = vi.fn(() => Promise.resolve("a"));
    await cache.latest(compute, { waitMs: 10 });
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(await cache.latest(compute, { waitMs: 10 })).toBe("a");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("serves an older run at once while one refresh runs behind it", async () => {
    const cache = makeCache();
    await cache.latest(() => Promise.resolve("old"), { waitMs: 10 });
    await vi.advanceTimersByTimeAsync(2 * MINUTE);

    const refresh = deferred<string>();
    const keepAlive = vi.fn();
    const compute = vi.fn(() => refresh.promise);
    expect(await cache.latest(compute, { waitMs: 2_500, keepAlive })).toBe(
      "old",
    );
    expect(await cache.latest(compute, { waitMs: 2_500, keepAlive })).toBe(
      "old",
    );
    expect(compute).toHaveBeenCalledTimes(1);
    expect(keepAlive).toHaveBeenCalledTimes(1);

    refresh.resolve("new");
    await keepAlive.mock.calls[0]?.[0];
    expect(await cache.latest(compute, { waitMs: 10 })).toBe("new");
  });

  it("never serves a run older than five minutes", async () => {
    const cache = makeCache();
    await cache.latest(() => Promise.resolve("ancient"), { waitMs: 10 });
    await vi.advanceTimersByTimeAsync(5 * MINUTE + 1);

    const refresh = deferred<string>();
    const pending = cache.latest(() => refresh.promise, { waitMs: 2_500 });
    await vi.advanceTimersByTimeAsync(2_500);
    expect(await pending).toBeNull();
  });

  it("doesn't keep a run that was paused part-way", async () => {
    const cache = makeCache();
    const frozen = deferred<string>();
    const keepAlive = vi.fn();
    const first = cache.latest(() => frozen.promise, {
      waitMs: 2_500,
      keepAlive,
    });
    await vi.advanceTimersByTimeAsync(2_500);
    expect(await first).toBeNull();

    // The instance sleeps for ten minutes, then the run "finishes" with
    // every check timed out.
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    frozen.resolve("all unknown");
    await keepAlive.mock.calls[0]?.[0];

    const compute = vi.fn(() => Promise.resolve("real"));
    expect(await cache.latest(compute, { waitMs: 2_500 })).toBe("real");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("reports a failed refresh and returns null, then tries again", async () => {
    const cache = makeCache();
    const onError = vi.fn();
    expect(
      await cache.latest(() => Promise.reject(new Error("db down")), {
        waitMs: 2_500,
        onError,
      }),
    ).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(
      await cache.latest(() => Promise.resolve("ok"), { waitMs: 2_500 }),
    ).toBe("ok");
  });
});

describe("run (the Connections page)", () => {
  it("always runs again, and its result is kept for the alerts", async () => {
    const cache = makeCache();
    const compute = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("one")
      .mockResolvedValueOnce("two");
    expect(await cache.run(compute)).toBe("one");
    expect(await cache.run(compute)).toBe("two");
    const alerts = vi.fn(() => Promise.resolve("never"));
    expect(await cache.latest(alerts, { waitMs: 10 })).toBe("two");
    expect(alerts).not.toHaveBeenCalled();
  });

  it("shares one run between the page and the alerts on it", async () => {
    const cache = makeCache();
    const gate = deferred<string>();
    const compute = vi.fn(() => gate.promise);
    const alerts = cache.latest(compute, { waitMs: 2_500 });
    const page = cache.run(compute);
    const again = cache.run(compute);
    gate.resolve("shared");
    expect(await Promise.all([alerts, page, again])).toEqual([
      "shared",
      "shared",
      "shared",
    ]);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("doesn't join a run that began before the page was asked for", async () => {
    const cache = makeCache();
    // The alerts on an earlier page started a refresh that is still running.
    const before = deferred<string>();
    const keepAlive = vi.fn();
    const alerts = cache.latest(() => before.promise, {
      waitMs: 100,
      keepAlive,
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(await alerts).toBeNull();

    // Something is connected, and two seconds later the page loads.
    await vi.advanceTimersByTimeAsync(2_000);
    const compute = vi.fn(() => Promise.resolve("after connecting"));
    expect(await cache.run(compute)).toBe("after connecting");
    expect(compute).toHaveBeenCalledTimes(1);

    // The older run finishing later doesn't replace the newer result.
    before.resolve("before connecting");
    await keepAlive.mock.calls[0]?.[0];
    const never = vi.fn(() => Promise.resolve("never"));
    expect(await cache.latest(never, { waitMs: 10 })).toBe("after connecting");
    expect(never).not.toHaveBeenCalled();
  });

  it("passes a failure on to the page and clears the run", async () => {
    const cache = makeCache();
    await expect(
      cache.run(() => Promise.reject(new Error("boom"))),
    ).rejects.toThrow("boom");
    expect(await cache.run(() => Promise.resolve("ok"))).toBe("ok");
  });
});

describe("invalidate (Check Again)", () => {
  it("forgets the last run and doesn't keep the one in progress", async () => {
    const cache = makeCache();
    await cache.run(() => Promise.resolve("before"));

    const stale = deferred<string>();
    const running = cache.run(() => stale.promise);
    cache.invalidate();

    // A new run starts instead of joining the one from before.
    const compute = vi.fn(() => Promise.resolve("after"));
    expect(await cache.run(compute)).toBe("after");
    expect(compute).toHaveBeenCalledTimes(1);

    stale.resolve("from before the change");
    expect(await running).toBe("from before the change");
    expect(await cache.latest(compute, { waitMs: 10 })).toBe("after");
  });
});
