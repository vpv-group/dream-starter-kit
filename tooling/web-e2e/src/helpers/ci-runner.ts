import type { PlaywrightTestConfig } from "@playwright/test";

type Project = NonNullable<PlaywrightTestConfig["projects"]>[number];

/** The parallel suite that most specs belong to. */
export const MAIN_SUITE = "chromium";

/** Playwright's test timeout when the config sets none. */
const DEFAULT_TIMEOUT = 30_000;

/**
 * The projects that must not run beside the main suite, because they change
 * site-wide settings (the chat paywall, the site license key, the account
 * model). They are the projects that depend on the main suite, directly or
 * through another such project, plus their teardowns.
 */
export function afterMainSuite(projects: readonly Project[]): Set<string> {
  const after = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const project of projects) {
      const name = project.name;
      if (!name || after.has(name)) continue;
      const deps = project.dependencies ?? [];
      if (deps.some((dep) => dep === MAIN_SUITE || after.has(dep))) {
        after.add(name);
        if (project.teardown) after.add(project.teardown);
        grew = true;
      }
    }
  }
  return after;
}

/**
 * Shapes the config for one CI runner, from E2E_SHARD (ci.yml →
 * integration-e2e sets it). Unset, as in local runs, the config is unchanged.
 *
 * Playwright never splits a project that another project depends on: it runs
 * it whole on every shard that needs it. The projects that change site-wide
 * settings depend on the main suite (they must not run beside it), so with
 * them in the run, `--shard` left nearly the whole suite on one runner. So:
 *
 * - `E2E_SHARD=N/M`: share N of M of everything else (the main suite and the
 *   module specs, after the founder setup), without those projects.
 * - `E2E_SHARD=serial`: only those projects, in their usual order. In place
 *   of the main suite (it runs on the other runners) they wait for what the
 *   main suite waits for: the founder setup. Behind the main suite they found
 *   the pages they visit already compiled; here `next dev` compiles each one
 *   on its first visit, inside the test (15–30s a page on a CI runner: one
 *   chat-paywall test spent 97s of its 120s on compiles and timed out twice).
 *   So their test timeout is doubled.
 */
export function forCiRunner<T extends PlaywrightTestConfig>(
  config: T,
  shard: string | undefined,
): T {
  if (!shard) return config;
  const projects = config.projects ?? [];
  const after = afterMainSuite(projects);

  if (shard === "serial") {
    const mainDeps =
      projects.find((project) => project.name === MAIN_SUITE)?.dependencies ??
      [];
    const needed = new Set(after);
    for (const dep of mainDeps) needed.add(dep);
    return {
      ...config,
      timeout: (config.timeout ?? DEFAULT_TIMEOUT) * 2,
      projects: projects
        .filter((project) => project.name && needed.has(project.name))
        .map((project) =>
          project.dependencies
            ? {
                ...project,
                dependencies: [
                  ...new Set(
                    project.dependencies.flatMap((dep) =>
                      dep === MAIN_SUITE ? mainDeps : [dep],
                    ),
                  ),
                ],
              }
            : project,
        ),
    };
  }

  const match = /^(\d+)\/(\d+)$/.exec(shard);
  if (!match) {
    throw new Error(`E2E_SHARD must be N/M or "serial", got "${shard}"`);
  }
  return {
    ...config,
    shard: { current: Number(match[1]), total: Number(match[2]) },
    projects: projects.filter(
      (project) => !(project.name && after.has(project.name)),
    ),
  };
}
