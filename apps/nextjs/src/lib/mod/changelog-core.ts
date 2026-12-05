import semver from "semver";

import type {
  KitChangelogEntry,
  KitModuleVersion,
  KitUpdatesArgs,
  KitUpdatesReport,
} from "@acme/mcp";

import { cleanVersion, sourceOf } from "./outdated-core";

/**
 * Dream's release notes for the `kit_updates` MCP tool (docs/MCP.md → Dream
 * updates): parse the changelog's RSS feed and the kit's GitHub releases into
 * one newest-first list, filter it, and report it with this site's kit and
 * module versions. Pure, so it unit-tests; changelog.ts does the fetching.
 */

// --- Text ----------------------------------------------------------------------

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, code: string) => {
      if (code.startsWith("#")) {
        const n =
          code[1] === "x" || code[1] === "X"
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff
          ? String.fromCodePoint(n)
          : match;
      }
      return ENTITIES[code.toLowerCase()] ?? match;
    },
  );
}

/** Tidy lines: one space between words, no blank or empty lines. */
function tidyLines(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Plain text (a title, a category) on one line. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Remove every match of `pattern`, again and again until nothing changes:
 * one pass can leave pieces that join into a new match
 * ("<scr<script></script>ipt>" → "<script>").
 */
function removeAll(text: string, pattern: RegExp): string {
  let previous: string;
  let current = text;
  do {
    previous = current;
    current = current.replace(pattern, "");
  } while (current !== previous);
  return current;
}

/**
 * The changelog's rich-text HTML as plain text: images and media dropped,
 * list items as "- " lines, paragraphs and headings on their own lines.
 * The result is text for the model, never HTML: every tag is removed.
 */
export function htmlToText(html: string): string {
  let text = removeAll(html, /<!--[\s\S]*?-->/g);
  text = removeAll(
    text,
    /<(picture|script|style|svg|video|audio|iframe|figure)\b[\s\S]*?<\/\1\s*>/gi,
  );
  text = text
    .replace(/<li\b[^>]*>\s*/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(
      /<\/?(p|div|h[1-6]|ul|ol|li|blockquote|pre|table|tr)\b[^>]*>/gi,
      "\n",
    );
  // Any other tag (img, source, strong, a…), and any "<" left without a tag.
  text = removeAll(text, /<[^>]*>/g).replace(/</g, "");
  return tidyLines(decodeEntities(text));
}

/**
 * A GitHub release body ("## What's Changed" plus "* title by @who in
 * …/pull/N") as plain lines: "- title (#N)".
 */
export function cleanReleaseBody(markdown: string): string {
  const lines: string[] = [];
  let skipping = false;
  for (const raw of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (/^#{1,6}\s/.test(line)) {
      skipping = /new contributors/i.test(line);
      if (/what's changed|what’s changed/i.test(line)) continue;
      if (skipping) continue;
      lines.push(line.replace(/^#{1,6}\s+/, ""));
      continue;
    }
    if (skipping || /^\*\*full changelog\*\*/i.test(line)) continue;
    lines.push(
      line
        .replace(/^[*+]\s+/, "- ")
        .replace(
          /\s+by @[\w-]+(?:\[bot\])? in https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull\/(\d+)\s*$/,
          " (#$1)",
        )
        .replace(/\s+by @[\w-]+(?:\[bot\])? in \S+\s*$/, ""),
    );
  }
  return tidyLines(lines.join("\n"));
}

/** Cut at a word boundary, marking the cut. */
export function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space >= max * 0.5 ? cut.slice(0, space) : cut).trimEnd()} …`;
}

// --- Sources ---------------------------------------------------------------------

/** "Dream Starter Kit 2.9: a redesigned admin" → "2.9". */
export function kitVersionFromTitle(title: string): string | null {
  const m = /\b(?:dream starter kit|kit)\s+v?(\d+\.\d+(?:\.\d+)?)\b/i.exec(
    title,
  );
  return m?.[1] ?? null;
}

function isoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** A tag's content, CDATA unwrapped (as-is) or entity-decoded. */
function tagText(xml: string, tag: string): string | null {
  const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(xml);
  return m?.[1] === undefined ? null : unwrap(m[1]);
}

function unwrap(raw: string): string {
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  return cdata?.[1] ?? decodeEntities(raw.trim());
}

/** Dream's changelog feed (RSS 2.0) as entries, in feed order. */
export function parseChangelogRss(xml: string): KitChangelogEntry[] {
  const items = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) ?? [];
  const entries: KitChangelogEntry[] = [];
  for (const item of items) {
    const title = oneLine(tagText(item, "title") ?? "");
    const url = (tagText(item, "link") ?? tagText(item, "guid") ?? "").trim();
    if (!title || !url) continue;
    const categories = [
      ...item.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/gi),
    ]
      .map((m) => oneLine(unwrap(m[1] ?? "")))
      .filter(Boolean);
    entries.push({
      title,
      version: kitVersionFromTitle(title),
      date: isoDate(tagText(item, "pubDate")),
      categories,
      url,
      text: htmlToText(tagText(item, "description") ?? ""),
      source: "changelog",
    });
  }
  return entries;
}

interface GithubRelease {
  tag_name?: unknown;
  name?: unknown;
  html_url?: unknown;
  published_at?: unknown;
  body?: unknown;
  draft?: unknown;
  prerelease?: unknown;
}

/** The kit's published GitHub releases (no drafts or pre-releases). */
export function parseGithubReleases(json: unknown): KitChangelogEntry[] {
  if (!Array.isArray(json)) return [];
  const entries: KitChangelogEntry[] = [];
  for (const r of json as GithubRelease[]) {
    if (r.draft === true || r.prerelease === true) continue;
    const version = cleanVersion(
      typeof r.tag_name === "string" ? r.tag_name : null,
    );
    if (!version || semver.prerelease(version)) continue;
    const url = typeof r.html_url === "string" ? r.html_url : "";
    if (!url) continue;
    entries.push({
      title:
        typeof r.name === "string" && r.name.trim()
          ? r.name.trim()
          : `Dream Starter Kit ${version}`,
      version,
      date: isoDate(typeof r.published_at === "string" ? r.published_at : null),
      categories: [],
      url,
      text: cleanReleaseBody(typeof r.body === "string" ? r.body : ""),
      source: "github-release",
    });
  }
  return entries;
}

/** "2.9" → 2.9.0; null for anything that isn't a version. */
function coerce(version: string | null | undefined): semver.SemVer | null {
  return version ? semver.coerce(version) : null;
}

function minorOf(version: string | null): string | null {
  const v = coerce(version);
  return v ? `${v.major}.${v.minor}` : null;
}

/**
 * One newest-first list. A changelog entry for kit X.Y stands for every X.Y.z
 * release, so GitHub releases only fill in the lines the changelog hasn't
 * written up yet.
 */
export function mergeEntries(
  changelog: KitChangelogEntry[],
  releases: KitChangelogEntry[],
): KitChangelogEntry[] {
  const covered = new Set(
    changelog.map((e) => minorOf(e.version)).filter(Boolean),
  );
  const merged = [
    ...changelog,
    ...releases.filter((r) => !covered.has(minorOf(r.version))),
  ];
  const time = (e: KitChangelogEntry) =>
    e.date ? Date.parse(e.date) : Number.NEGATIVE_INFINITY;
  return merged.sort((a, b) => {
    const ta = time(a);
    const tb = time(b);
    if (ta !== tb) return tb > ta ? 1 : -1;
    const va = coerce(a.version);
    const vb = coerce(b.version);
    return va && vb ? semver.rcompare(va, vb) : 0;
  });
}

// --- Filters ---------------------------------------------------------------------

export const DEFAULT_LIMIT = 5;
export const MAX_LIMIT = 20;
/** Characters of entry text in one answer, shared by the entries shown. */
const TEXT_BUDGET = 4500;

export interface Selection {
  entries: KitChangelogEntry[];
  matching: number;
  problem: string | null;
}

/**
 * `since` (a version, a date, or "installed"), `query` (every word must
 * appear), then `limit`, with each entry's text clipped so a whole answer
 * fits in the assistant's tool output.
 */
export function selectEntries(
  all: KitChangelogEntry[],
  args: KitUpdatesArgs,
  installedKit: string,
): Selection {
  let entries = all;
  let problem: string | null = null;

  const since = args.since?.trim();
  if (since) {
    const asVersion =
      since.toLowerCase() === "installed"
        ? coerce(installedKit)
        : /^v?\d+(\.\d+){0,2}$/i.test(since)
          ? coerce(since)
          : null;
    const asDate = asVersion ? null : Date.parse(since);
    if (asVersion) {
      // Unversioned entries go by the date of the newest entry at or below it.
      const cutoff = all
        .filter((e) => {
          const v = coerce(e.version);
          return v && semver.lte(v, asVersion) && e.date;
        })
        .map((e) => Date.parse(e.date ?? ""))
        .reduce((max, t) => Math.max(max, t), Number.NEGATIVE_INFINITY);
      entries = entries.filter((e) => {
        const v = coerce(e.version);
        if (v) return semver.gt(v, asVersion);
        return !e.date || Date.parse(e.date) > cutoff;
      });
    } else if (asDate !== null && !Number.isNaN(asDate)) {
      entries = entries.filter(
        (e) => e.date !== null && Date.parse(e.date) >= asDate,
      );
    } else {
      problem = `Ignored since "${since}": use a version (2.15), a date (2026-11-01) or "installed".`;
    }
  }

  const words = (args.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length > 0) {
    entries = entries.filter((e) => {
      const hay = [e.title, e.version ?? "", e.text, ...e.categories]
        .join(" ")
        .toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }

  const limit = Math.min(
    Math.max(Math.trunc(args.limit ?? DEFAULT_LIMIT), 1),
    MAX_LIMIT,
  );
  const shown = entries.slice(0, limit);
  const perEntry = Math.max(
    300,
    Math.min(1500, Math.floor(TEXT_BUDGET / Math.max(shown.length, 1))),
  );
  return {
    entries: shown.map((e) => ({ ...e, text: clipText(e.text, perEntry) })),
    matching: entries.length,
    problem,
  };
}

// --- Report ----------------------------------------------------------------------

export interface ModuleInput {
  installed: { slug: string; name: string; version: string }[];
  lock: Record<string, { version: string; source: unknown }>;
  catalog: { slug: string; latest?: string }[];
}

/**
 * Installed modules with where they come from; registry and GitHub modules
 * also get the catalog's newest release. Modules from the kit ("local")
 * update with the kit, so they get no version of their own to compare.
 */
export function moduleVersions(input: ModuleInput): KitModuleVersion[] {
  const catalog = new Map(input.catalog.map((e) => [e.slug, e]));
  return input.installed
    .map((mod): KitModuleVersion => {
      const lockSource = sourceOf(input.lock[mod.slug]?.source);
      const source = lockSource === "local" ? "kit" : lockSource;
      const row: KitModuleVersion = {
        slug: mod.slug,
        name: mod.name,
        version: mod.version,
        source,
      };
      if (source === "kit") return row;
      const latest = cleanVersion(catalog.get(mod.slug)?.latest);
      const installed = cleanVersion(mod.version);
      if (latest) row.latest = latest;
      if (latest && installed && semver.gt(latest, installed)) {
        row.updateAvailable = true;
      }
      return row;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The newest kit version with notes, when it's an older line (X.Y) than the
 * installed kit, so the answer can say its notes are behind; else null.
 */
export function notesBehind(
  all: KitChangelogEntry[],
  installed: string,
): string | null {
  const site = coerce(installed);
  let newest: { version: string; parsed: semver.SemVer } | null = null;
  for (const e of all) {
    const parsed = coerce(e.version);
    if (e.version && parsed && (!newest || semver.gt(parsed, newest.parsed))) {
      newest = { version: e.version, parsed };
    }
  }
  if (!site || !newest) return null;
  const line = (v: semver.SemVer) => `${v.major}.${v.minor}.0`;
  return semver.gt(line(site), line(newest.parsed)) ? newest.version : null;
}

/**
 * Longest answer, as the MCP tool sends it (pretty-printed JSON). The admin
 * assistant cuts tool output at 8,000 characters (chat's TOOL_OUTPUT_LIMIT).
 */
export const MAX_REPORT_CHARS = 7500;
const FIT_STEPS = [900, 600, 400, 250, 150, 100];

/**
 * Shorten entry text step by step, then drop the oldest entries, until the
 * report fits (`matching` still says how many there were).
 */
export function fitReport(report: KitUpdatesReport): KitUpdatesReport {
  const size = (r: KitUpdatesReport) => JSON.stringify(r, null, 2).length;
  let fitted = report;
  for (const max of FIT_STEPS) {
    if (size(fitted) <= MAX_REPORT_CHARS) return fitted;
    fitted = {
      ...fitted,
      entries: fitted.entries.map((e) => ({
        ...e,
        text: clipText(e.text, max),
      })),
    };
  }
  while (size(fitted) > MAX_REPORT_CHARS && fitted.entries.length > 1) {
    fitted = { ...fitted, entries: fitted.entries.slice(0, -1) };
  }
  return fitted;
}

/** A source that was read, or why it couldn't be. */
export type SourceResult =
  { ok: true; entries: KitChangelogEntry[] } | { ok: false; problem: string };

export function buildKitUpdatesReport(input: {
  args: KitUpdatesArgs;
  kit: { installed: string; latest: string | null };
  modules: KitModuleVersion[];
  changelog: SourceResult;
  releases: SourceResult;
  changelogPage: string;
}): KitUpdatesReport {
  const problems: string[] = [];
  for (const source of [input.changelog, input.releases]) {
    if (!source.ok) problems.push(source.problem);
  }
  const all = mergeEntries(
    input.changelog.ok ? input.changelog.entries : [],
    input.releases.ok ? input.releases.entries : [],
  );
  const selection = selectEntries(all, input.args, input.kit.installed);
  if (selection.problem) problems.push(selection.problem);

  const installed = cleanVersion(input.kit.installed) ?? input.kit.installed;
  const behind = notesBehind(all, installed);
  if (behind) {
    problems.push(
      `Release notes stop at kit ${behind}, but this site runs ${installed}: ` +
        `newer changes aren't written up here yet (see ${input.changelogPage}).`,
    );
  }
  const latest = cleanVersion(input.kit.latest);
  return fitReport({
    kit: {
      installed,
      latest,
      updateAvailable: Boolean(
        latest && semver.valid(installed) && semver.gt(latest, installed),
      ),
    },
    modules: input.modules,
    entries: selection.entries,
    matching: selection.matching,
    changelogPage: input.changelogPage,
    problems,
  });
}
