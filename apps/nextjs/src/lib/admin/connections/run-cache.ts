/**
 * The last finished run of a slow job, with at most one run in progress.
 * Pure (no env, no Next, injected clock), so it is unit tested directly
 * (run-cache.test.ts); `run.ts` uses it for the connections checks.
 *
 * - `run` always works on a new result: it starts a run, or joins one that
 *   began in the last `joinMs` (the same page asking twice). It never joins
 *   an older one, which may have begun before something changed. Every
 *   finished run is kept for `latest`.
 * - `latest` is for readers that must stay fast (the admin alerts, on every
 *   /admin page): a recent run as it is; an older one while a refresh
 *   runs; and with nothing recent enough to show, the refresh itself, but
 *   only for `waitMs`.
 */

export interface RunCacheOptions {
  /** A finished run this recent is served as it is. */
  freshMs: number;
  /** A finished run older than this is never served. */
  maxAgeMs: number;
  /** `run` joins a run in progress only if it began this recently. */
  joinMs: number;
  /**
   * A run that took longer than this was paused part-way (a frozen
   * serverless instance): its result is returned to whoever waited, but
   * not kept, because its checks timed out without really running.
   */
  maxRunMs: number;
  now?: () => number;
}

export interface LatestOptions {
  /** Longest to wait for a run when there is none recent enough to show. */
  waitMs: number;
  /**
   * Keeps a run this call started alive after the response is sent (Next's
   * `after`), so a serverless host doesn't stop it half-way.
   */
  keepAlive?: (run: Promise<unknown>) => void;
  /** A failed refresh (the caller gets null). */
  onError?: (error: unknown) => void;
}

export interface RunCache<T> {
  run(compute: () => Promise<T>): Promise<T>;
  latest(compute: () => Promise<T>, opts: LatestOptions): Promise<T | null>;
  /** Forget the last run, and don't keep or share the one in progress. */
  invalidate(): void;
}

export function createRunCache<T>(options: RunCacheOptions): RunCache<T> {
  const now = options.now ?? Date.now;
  let last: { at: number; startedAt: number; value: T } | null = null;
  let inflight: { run: Promise<T>; startedAt: number } | null = null;
  /** Bumped by `invalidate`: a run from before it is never kept. */
  let generation = 0;

  function start(compute: () => Promise<T>): Promise<T> {
    const startedAt = now();
    const mine = generation;
    const done = () => {
      if (inflight?.run === run) inflight = null;
    };
    const run: Promise<T> = Promise.resolve()
      .then(compute)
      .then(
        (value) => {
          const at = now();
          const paused = at - startedAt > options.maxRunMs;
          // Two runs can overlap: the one that began later wins.
          const newest = !last || startedAt >= last.startedAt;
          if (mine === generation && !paused && newest) {
            last = { at, startedAt, value };
          }
          done();
          return value;
        },
        (error: unknown) => {
          done();
          throw error;
        },
      );
    inflight = { run, startedAt };
    return run;
  }

  return {
    run(compute) {
      return inflight && now() - inflight.startedAt <= options.joinMs
        ? inflight.run
        : start(compute);
    },

    async latest(compute, opts) {
      const age = last ? now() - last.at : Infinity;
      if (last && age <= options.freshMs) return last.value;

      const started = inflight === null;
      const refresh = (inflight?.run ?? start(compute)).then(
        (value): T | null => value,
        (error: unknown) => {
          opts.onError?.(error);
          return null;
        },
      );
      if (started) opts.keepAlive?.(refresh);
      if (last && age <= options.maxAgeMs) return last.value;

      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), opts.waitMs);
      });
      try {
        return await Promise.race([refresh, timeout]);
      } finally {
        clearTimeout(timer);
      }
    },

    invalidate() {
      last = null;
      inflight = null;
      generation += 1;
    },
  };
}
