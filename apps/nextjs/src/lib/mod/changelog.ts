import "server-only";

import type { KitUpdatesArgs, KitUpdatesReport } from "@acme/mcp";
import { KIT_VERSION } from "@acme/config";

import type { SourceResult } from "./changelog-core";
import { modulesLock } from "~/mod/lock.generated";
import { modInstalled } from "~/mod/registry.data.generated";
import {
  buildKitUpdatesReport,
  moduleVersions,
  parseChangelogRss,
  parseGithubReleases,
} from "./changelog-core";
import {
  DREAM_CHANGELOG_FEED,
  DREAM_CHANGELOG_PAGE,
  KIT_REPOSITORY,
  latestKitRelease,
} from "./kit-release";
import { moduleCatalog } from "./outdated";

/**
 * What `kit_updates` returns (docs/MCP.md → Dream updates): Dream's changelog
 * feed, the kit's GitHub releases for versions the changelog doesn't cover
 * yet, and this site's kit and module versions. Both feeds are public GETs
 * that send nothing about the site, cached for an hour in Next's data cache
 * (like the Updates banner's `latestKitRelease`). Never throws: a source that
 * can't be read becomes a line in `problems`.
 */

/** Longest wait for one source, so a slow feed can't hold up the assistant. */
const TIMEOUT_MS = 8000;

async function withTimeout<T>(promise: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${what} took too long`)),
          TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function reason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function changelogFeed(): Promise<SourceResult> {
  try {
    const res = await withTimeout(
      fetch(DREAM_CHANGELOG_FEED, {
        headers: {
          Accept: "application/rss+xml, application/xml;q=0.9",
          "User-Agent": "dream-starter-kit",
        },
        next: { revalidate: 3600, tags: ["dream-changelog"] },
      }),
      "Dream's changelog",
    );
    if (!res.ok) {
      return {
        ok: false,
        problem: `Couldn't read Dream's changelog (HTTP ${res.status}).`,
      };
    }
    return { ok: true, entries: parseChangelogRss(await res.text()) };
  } catch (err) {
    return {
      ok: false,
      problem: `Couldn't read Dream's changelog (${reason(err)}).`,
    };
  }
}

async function githubReleases(): Promise<SourceResult> {
  try {
    const res = await withTimeout(
      fetch(
        `https://api.github.com/repos/${KIT_REPOSITORY}/releases?per_page=50`,
        {
          headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": "dream-starter-kit",
          },
          next: { revalidate: 3600, tags: ["kit-release"] },
        },
      ),
      "The kit's GitHub releases",
    );
    if (!res.ok) {
      return {
        ok: false,
        problem: `Couldn't read the kit's GitHub release notes (HTTP ${res.status}).`,
      };
    }
    return { ok: true, entries: parseGithubReleases(await res.json()) };
  } catch (err) {
    return {
      ok: false,
      problem: `Couldn't read the kit's GitHub release notes (${reason(err)}).`,
    };
  }
}

export async function loadKitUpdates(
  args: KitUpdatesArgs,
): Promise<KitUpdatesReport> {
  const [changelog, releases, latest, catalog] = await Promise.all([
    changelogFeed(),
    githubReleases(),
    latestKitRelease(),
    moduleCatalog(),
  ]);
  return buildKitUpdatesReport({
    args,
    kit: { installed: KIT_VERSION, latest },
    modules: moduleVersions({
      installed: modInstalled,
      lock: modulesLock.modules,
      catalog,
    }),
    changelog,
    releases,
    changelogPage: DREAM_CHANGELOG_PAGE,
  });
}
