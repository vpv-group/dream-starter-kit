import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { McpToolContext } from "../payload-context";
import { jsonResult, runTool } from "./shared";

/** One release note: a Dream changelog entry, or a GitHub release. */
export interface KitChangelogEntry {
  title: string;
  /** The kit version the entry is about ("2.9", "2.18.0"), when known. */
  version: string | null;
  /** ISO date it was published. */
  date: string | null;
  categories: string[];
  url: string;
  /** Plain text, clipped. */
  text: string;
  /**
   * `changelog`: Dream's changelog (written for people). `github-release`:
   * the kit's GitHub release notes, for versions the changelog doesn't have
   * yet (a list of merged pull requests).
   */
  source: "changelog" | "github-release";
}

export interface KitModuleVersion {
  slug: string;
  name: string;
  version: string;
  /** `kit` (ships with the kit and updates with it), `registry` or `github`. */
  source: string;
  /** Newest release in Dream's module catalog, when listed there. */
  latest?: string;
  updateAvailable?: true;
}

/** What `kit_updates` returns. The host builds it (it fetches the feeds). */
export interface KitUpdatesReport {
  kit: { installed: string; latest: string | null; updateAvailable: boolean };
  modules: KitModuleVersion[];
  /** Newest first. */
  entries: KitChangelogEntry[];
  /** Entries that matched `since`/`query`, before `limit`. */
  matching: number;
  /** Dream's changelog page, for links and when the feed is down. */
  changelogPage: string;
  /** Sources that couldn't be read, or input that was ignored. */
  problems: string[];
}

export interface KitUpdatesArgs {
  /** A version ("2.15"), an ISO date, or "installed". */
  since?: string;
  query?: string;
  limit?: number;
}

/**
 * `kit_updates`: what's new in Dream (the kit and its modules) and what this
 * site runs. The release notes live outside the CMS (Dream's changelog feed,
 * the kit's GitHub releases), so the host injects `ctx.kitUpdates`, which
 * fetches and caches them; this package only describes the tool. Read-only.
 * Not registered when the host didn't inject it (unit tests, Partner callers).
 */
export function registerUpdateTools(
  server: McpServer,
  ctx: McpToolContext,
): void {
  const kitUpdates = ctx.kitUpdates;
  if (!kitUpdates) return;

  server.registerTool(
    "kit_updates",
    {
      title: "Dream updates",
      annotations: { readOnlyHint: true, openWorldHint: true },
      description:
        "What's new in Dream: release notes for the Dream Starter Kit and its " +
        "modules, newest first, with the kit and module versions this site " +
        "runs and whether an update is available. Use it for any question " +
        "about Dream, kit or module updates, releases, versions, the " +
        "changelog or what's new, instead of searching the site's content " +
        "(release notes aren't in the CMS). Entries with source " +
        "`changelog` come from Dream's changelog; `github-release` entries " +
        "are the kit's GitHub release notes (merged pull requests) for " +
        "versions the changelog doesn't cover yet. Modules with source `kit` " +
        "ship with the kit and update with it. Link entries by their url.",
      inputSchema: {
        since: z
          .string()
          .max(40)
          .optional()
          .describe(
            "Only entries after this: a version (2.15), an ISO date " +
              "(2026-11-01), or `installed` for everything newer than this " +
              "site's kit version.",
          ),
        query: z
          .string()
          .max(200)
          .optional()
          .describe("Only entries that mention all of these words."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("How many entries (default 5, at most 20)."),
      },
    },
    ({ since, query, limit }) =>
      runTool(async () =>
        jsonResult(await kitUpdates({ since, query, limit })),
      ),
  );
}
