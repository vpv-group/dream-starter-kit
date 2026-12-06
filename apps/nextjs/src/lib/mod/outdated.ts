import "server-only";

import { KIT_VERSION } from "@acme/config";

import type { GithubPr, OpsPr } from "./ops-core";
import type { OutdatedInput, OutdatedState } from "./outdated-core";
import { modulesLock } from "~/mod/lock.generated";
import { modInstalled } from "~/mod/registry.data.generated";
import { githubApi, githubConnected } from "./admin-ops";
import { catalogUrl, fetchEntitlements } from "./dream-registry";
import { latestKitRelease } from "./kit-release";
import { toOpsPrs } from "./ops-core";
import { planOutdated } from "./outdated-core";
import { getUpdates } from "./updates";

/**
 * Is the kit or any installed module behind its newest release, and is an
 * update PR already open for it (outdated-core.ts decides)? Used by the
 * "Updates available" bar (GET /api/modules/outdated) and by the admin's
 * alerts. Every outside call fails soft to "unknown". Callers check that the
 * user is an admin.
 */

interface CatalogBody {
  modules?: { slug: string; latest?: string; kitCompat?: string }[];
}

/** Dream's module catalog (newest release of each module), cached 5 minutes. */
export async function moduleCatalog(): Promise<OutdatedInput["catalog"]> {
  try {
    const res = await fetch(catalogUrl(), { next: { revalidate: 300 } });
    return res.ok ? (((await res.json()) as CatalogBody).modules ?? []) : [];
  } catch {
    return [];
  }
}

export async function loadOutdated(): Promise<
  OutdatedState & {
    githubConnected: boolean;
    /** Open update PRs, for their progress (lib/mod/update-progress.ts). */
    prs: OpsPr[];
    settings: { autoMerge: boolean; autoFinish: boolean | null } | null;
  }
> {
  const connected = await githubConnected();
  const [latest, entries, entitlements, updates, prs, runs] = await Promise.all(
    [
      latestKitRelease(),
      moduleCatalog(),
      fetchEntitlements(),
      getUpdates(),
      connected
        ? githubApi("/pulls?state=open&per_page=50").then(async (res) =>
            res.ok ? toOpsPrs((await res.json()) as GithubPr[]) : [],
          )
        : Promise.resolve([]),
      connected
        ? githubApi("/actions/workflows/module-ops.yml/runs?per_page=10").then(
            async (res) =>
              res.ok
                ? ((
                    (await res.json()) as {
                      workflow_runs?: { status: string }[];
                    }
                  ).workflow_runs ?? [])
                : [],
          )
        : Promise.resolve([]),
    ],
  );

  const state = planOutdated({
    kit: { current: KIT_VERSION, latest },
    installed: modInstalled,
    lock: modulesLock.modules,
    catalog: entries,
    entitled: new Set(
      entitlements.status === "active"
        ? entitlements.entitlements.map((e) => e.slug)
        : [],
    ),
    settings:
      updates.status === "ok" ? updates.settings : { paused: [], skipped: [] },
    prs,
    runs,
  });

  return {
    ...state,
    githubConnected: connected,
    prs,
    settings:
      updates.status === "ok"
        ? {
            // Paused after a failed deploy, or held: only approved PRs merge.
            autoMerge:
              updates.settings.autoMerge &&
              !updates.settings.pausedReason &&
              !updates.hold,
            autoFinish: updates.settings.autoFinish,
          }
        : null,
  };
}
