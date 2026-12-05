import { describe, expect, it } from "vitest";

import type { KitChangelogEntry } from "@acme/mcp";

import {
  buildKitUpdatesReport,
  cleanReleaseBody,
  clipText,
  fitReport,
  htmlToText,
  kitVersionFromTitle,
  MAX_REPORT_CHARS,
  mergeEntries,
  moduleVersions,
  parseChangelogRss,
  parseGithubReleases,
  selectEntries,
} from "./changelog-core";

/** Shaped like meetdream.com's feed: CDATA rich text with <picture>, escaped HTML. */
const FEED = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Changelog</title><link>https://www.meetdream.com/changelog</link><description>Follow the latest improvements and updates.</description>
<item><title>Dream Starter Kit 2.9: a redesigned admin</title><link>https://www.meetdream.com/changelog/dream-starter-kit-2-9</link><guid isPermaLink="true">https://www.meetdream.com/changelog/dream-starter-kit-2-9</guid><pubDate>Sun, 29 Nov 2026 18:00:00 GMT</pubDate><category>New</category><description><![CDATA[<p>The admin is reorganized around what you do.</p><div class="payload-richtext"><picture>
        <source
          media="(max-width: 400px)"
          srcset="https://cdn.example.test/greeting-400x250.png"
          type="image/png"
        />
      <img
        alt="Admin panel redesign"
        src="https://cdn.example.test/greeting.png"
      />
    </picture><ul class="list-bullet"><li
          class=""
          style=""
          value="1"
        ><strong>Home</strong> shows a setup guide &amp; your key numbers.</li><li value="2"><strong>Alerts</strong> collects warnings you&#39;ll handle later.</li></ul></div>]]></description></item>
<item><title>Dream Starter Kit 2.8: manage plans &amp; coupons with AI</title><link>https://www.meetdream.com/changelog/dream-starter-kit-2-8</link><pubDate>Sat, 28 Nov 2026 18:00:00 GMT</pubDate><category>New</category><category><![CDATA[AI]]></category><description>&lt;p&gt;Billing tools for &lt;strong&gt;MCP&lt;/strong&gt;.&lt;/p&gt;</description></item>
<item><title>Spring cleaning</title><link>https://www.meetdream.com/changelog/spring-cleaning</link><pubDate>Fri, 27 Nov 2026 12:00:00 GMT</pubDate><description><![CDATA[<p>Smaller fixes.</p>]]></description></item>
<item><title>No link, skipped</title></item>
</channel></rss>`;

const repo = "https://github.com/vpv-group/dream-starter-kit";

const RELEASES = [
  {
    tag_name: "v2.18.0",
    name: "Dream Starter Kit 2.18.0",
    html_url: `${repo}/releases/tag/v2.18.0`,
    published_at: "2026-12-05T07:09:29Z",
    draft: false,
    prerelease: false,
    body: [
      "## What's Changed",
      `* feat(updates): Claude finishes update PRs by @someone in ${repo}/pull/334`,
      "",
      "## New Contributors",
      `* @someone made their first contribution in ${repo}/pull/1`,
      "",
      `**Full Changelog**: ${repo}/compare/v2.17.0...v2.18.0`,
    ].join("\r\n"),
  },
  {
    tag_name: "v2.10.0",
    name: "",
    html_url: `${repo}/releases/tag/v2.10.0`,
    published_at: "2026-11-30T10:00:00Z",
    body: `* fix(chat): channel paywall by @dependabot[bot] in ${repo}/pull/300`,
  },
  // Covered by the changelog's 2.9 entry.
  {
    tag_name: "v2.9.1",
    name: "Dream Starter Kit 2.9.1",
    html_url: `${repo}/releases/tag/v2.9.1`,
    published_at: "2026-11-29T20:00:00Z",
    body: "* fix: a 2.9 patch",
  },
  { tag_name: "v2.19.0-rc.1", html_url: `${repo}/x`, prerelease: true },
  { tag_name: "v2.20.0", html_url: `${repo}/y`, draft: true },
  { tag_name: "not-a-version", html_url: `${repo}/z` },
];

function entries(): KitChangelogEntry[] {
  return mergeEntries(parseChangelogRss(FEED), parseGithubReleases(RELEASES));
}

describe("parseChangelogRss", () => {
  const parsed = parseChangelogRss(FEED);

  it("reads each item with a title and a link", () => {
    expect(parsed.map((e) => e.title)).toEqual([
      "Dream Starter Kit 2.9: a redesigned admin",
      "Dream Starter Kit 2.8: manage plans & coupons with AI",
      "Spring cleaning",
    ]);
    expect(parsed[0]).toMatchObject({
      version: "2.9",
      date: "2026-11-29T18:00:00.000Z",
      categories: ["New"],
      url: "https://www.meetdream.com/changelog/dream-starter-kit-2-9",
      source: "changelog",
    });
    expect(parsed[1]?.categories).toEqual(["New", "AI"]);
    expect(parsed[2]?.version).toBeNull();
  });

  it("turns the rich text into plain lines, without images", () => {
    expect(parsed[0]?.text).toBe(
      [
        "The admin is reorganized around what you do.",
        "- Home shows a setup guide & your key numbers.",
        "- Alerts collects warnings you'll handle later.",
      ].join("\n"),
    );
    expect(parsed[0]?.text).not.toMatch(/png|srcset|</);
  });

  it("reads escaped (non-CDATA) HTML too", () => {
    expect(parsed[1]?.text).toBe("Billing tools for MCP.");
  });

  it("returns nothing for a page that isn't a feed", () => {
    expect(parseChangelogRss("<html><body>Not found</body></html>")).toEqual(
      [],
    );
  });
});

describe("text helpers", () => {
  it("finds the kit version in a title", () => {
    expect(
      kitVersionFromTitle("Dream Starter Kit 2.9: a redesigned admin"),
    ).toBe("2.9");
    expect(kitVersionFromTitle("Kit v2.18.1 is out")).toBe("2.18.1");
    expect(kitVersionFromTitle("AI Chat 1.8: voice")).toBeNull();
  });

  it("keeps headings and breaks as lines", () => {
    expect(htmlToText("<h2>New</h2><p>One<br/>Two &lt;3</p>")).toBe(
      "New\nOne\nTwo <3",
    );
  });

  it("leaves no markup, even when removals would join into new tags", () => {
    for (const html of [
      "<scr<script>x</script>ipt>alert(1)</script>",
      "<<script>script>alert(1)<</script>/script>",
      "<!<!-- a -->-- b -->ok",
      "<img src=x onerror=alert(1)//",
      "<b<i>>bold</b>",
    ]) {
      const text = htmlToText(html);
      expect(text).not.toMatch(/<|<script|<!--/i);
    }
    expect(htmlToText("<p>Kept &lt;b&gt; as text</p>")).toBe(
      "Kept <b> as text",
    );
  });

  it("cleans GitHub's generated release notes", () => {
    expect(cleanReleaseBody(RELEASES[0]?.body ?? "")).toBe(
      "- feat(updates): Claude finishes update PRs (#334)",
    );
    expect(cleanReleaseBody(RELEASES[1]?.body ?? "")).toBe(
      "- fix(chat): channel paywall (#300)",
    );
  });

  it("clips at a word boundary", () => {
    expect(clipText("short", 10)).toBe("short");
    expect(clipText("one two three four", 12)).toBe("one two …");
  });
});

describe("parseGithubReleases", () => {
  it("keeps published, stable releases only", () => {
    const releases = parseGithubReleases(RELEASES);
    expect(releases.map((r) => r.version)).toEqual([
      "2.18.0",
      "2.10.0",
      "2.9.1",
    ]);
    expect(releases[1]).toMatchObject({
      title: "Dream Starter Kit 2.10.0",
      source: "github-release",
      categories: [],
    });
  });

  it("ignores a body that isn't a list", () => {
    expect(parseGithubReleases({ message: "rate limited" })).toEqual([]);
  });
});

describe("mergeEntries", () => {
  it("fills the lines the changelog lacks with GitHub releases, newest first", () => {
    expect(entries().map((e) => e.version ?? e.title)).toEqual([
      "2.18.0",
      "2.10.0",
      "2.9",
      "2.8",
      "Spring cleaning",
    ]);
  });

  it("puts undated entries last", () => {
    const [newest, , spring] = parseChangelogRss(FEED);
    if (!newest || !spring) throw new Error("fixture changed");
    const merged = mergeEntries(
      [{ ...spring, date: null, title: "Undated" }, newest],
      [],
    );
    expect(merged.map((e) => e.title)).toEqual([
      "Dream Starter Kit 2.9: a redesigned admin",
      "Undated",
    ]);
  });
});

describe("selectEntries", () => {
  const titles = (args: Parameters<typeof selectEntries>[1], kit = "2.9.0") =>
    selectEntries(entries(), args, kit).entries.map(
      (e) => e.version ?? e.title,
    );

  it("shows the newest five by default", () => {
    const selection = selectEntries(entries(), {}, "2.18.0");
    expect(selection.entries).toHaveLength(5);
    expect(selection.matching).toBe(5);
    expect(selection.problem).toBeNull();
  });

  it("since installed: only what's newer than this site's kit", () => {
    expect(titles({ since: "installed" })).toEqual(["2.18.0", "2.10.0"]);
    expect(titles({ since: "installed" }, "2.18.0")).toEqual([]);
  });

  it("since a version: newer kit versions, and unversioned entries after it", () => {
    expect(titles({ since: "2.8" })).toEqual(["2.18.0", "2.10.0", "2.9"]);
    expect(titles({ since: "v2.7.0" })).toEqual([
      "2.18.0",
      "2.10.0",
      "2.9",
      "2.8",
      "Spring cleaning",
    ]);
  });

  it("since a date: published on or after it", () => {
    expect(titles({ since: "2026-11-30" })).toEqual(["2.18.0", "2.10.0"]);
  });

  it("reports a since it can't read, and ignores it", () => {
    const selection = selectEntries(entries(), { since: "whenever" }, "2.9.0");
    expect(selection.entries).toHaveLength(5);
    expect(selection.problem).toMatch(/Ignored since "whenever"/);
  });

  it("query: every word must appear", () => {
    expect(titles({ query: "chat" })).toEqual(["2.10.0"]);
    expect(titles({ query: "home SETUP" })).toEqual(["2.9"]);
    expect(titles({ query: "home billing" })).toEqual([]);
  });

  it("limit: counts what matched, clamps to 1–20", () => {
    const one = selectEntries(entries(), { limit: 1 }, "2.9.0");
    expect(one.entries).toHaveLength(1);
    expect(one.matching).toBe(5);
    expect(
      selectEntries(entries(), { limit: 0 }, "2.9.0").entries,
    ).toHaveLength(1);
  });

  it("clips each entry's text so the answer stays short", () => {
    const long = entries().map((e) => ({ ...e, text: "word ".repeat(1000) }));
    const [only] = selectEntries(long, { limit: 1 }, "2.9.0").entries;
    expect(only?.text.length).toBeLessThanOrEqual(1502);
    const five = selectEntries(long, {}, "2.9.0").entries;
    for (const e of five) expect(e.text.length).toBeLessThanOrEqual(902);
  });
});

describe("moduleVersions", () => {
  it("compares registry and GitHub modules with the catalog; kit modules ship with the kit", () => {
    expect(
      moduleVersions({
        installed: [
          { slug: "projects", name: "Projects", version: "2.0.0" },
          { slug: "chat", name: "AI Chat", version: "1.7.0" },
          { slug: "crm", name: "CRM", version: "1.2.0" },
        ],
        lock: {
          chat: { version: "1.7.0", source: "local" },
          crm: { version: "1.2.0", source: { type: "registry" } },
          projects: { version: "2.0.0", source: "github" },
        },
        catalog: [
          { slug: "chat", latest: "9.9.9" },
          { slug: "crm", latest: "1.3.0" },
          { slug: "projects", latest: "2.0.0" },
        ],
      }),
    ).toEqual([
      { slug: "chat", name: "AI Chat", version: "1.7.0", source: "kit" },
      {
        slug: "crm",
        name: "CRM",
        version: "1.2.0",
        source: "registry",
        latest: "1.3.0",
        updateAvailable: true,
      },
      {
        slug: "projects",
        name: "Projects",
        version: "2.0.0",
        source: "github",
        latest: "2.0.0",
      },
    ]);
  });
});

describe("fitReport", () => {
  it("leaves a short report alone, shortens a long one", () => {
    const report = buildKitUpdatesReport({
      args: {},
      kit: { installed: "2.9.0", latest: null },
      modules: [],
      changelog: { ok: true, entries: parseChangelogRss(FEED) },
      releases: { ok: true, entries: [] },
      changelogPage: "https://www.meetdream.com/changelog",
    });
    expect(fitReport(report)).toEqual(report);
    const long = {
      ...report,
      entries: report.entries.map((e) => ({ ...e, text: "x ".repeat(4000) })),
    };
    const fitted = fitReport(long);
    expect(fitted.entries).toHaveLength(3);
    expect(JSON.stringify(fitted, null, 2).length).toBeLessThanOrEqual(
      MAX_REPORT_CHARS,
    );
  });
});

describe("buildKitUpdatesReport", () => {
  const base = {
    args: {},
    kit: { installed: "2.9.0", latest: "v2.18.0" },
    modules: [],
    changelogPage: "https://www.meetdream.com/changelog",
  };

  it("reports the installed and newest kit, and the entries", () => {
    const report = buildKitUpdatesReport({
      ...base,
      changelog: { ok: true, entries: parseChangelogRss(FEED) },
      releases: { ok: true, entries: parseGithubReleases(RELEASES) },
    });
    expect(report.kit).toEqual({
      installed: "2.9.0",
      latest: "2.18.0",
      updateAvailable: true,
    });
    expect(report.entries[0]?.version).toBe("2.18.0");
    expect(report.problems).toEqual([]);
  });

  it("keeps what it could read and says what it couldn't", () => {
    const report = buildKitUpdatesReport({
      ...base,
      kit: { installed: "2.9.0", latest: null },
      changelog: { ok: true, entries: parseChangelogRss(FEED) },
      releases: {
        ok: false,
        problem: "Couldn't read the releases (HTTP 403).",
      },
    });
    expect(report.kit.updateAvailable).toBe(false);
    expect(report.entries.map((e) => e.source)).not.toContain("github-release");
    expect(report.problems).toEqual(["Couldn't read the releases (HTTP 403)."]);
  });

  it("says when the notes stop before this site's kit line", () => {
    const changelogOnly = {
      ...base,
      changelog: { ok: true as const, entries: parseChangelogRss(FEED) },
      releases: { ok: false as const, problem: "releases down" },
    };
    expect(
      buildKitUpdatesReport({
        ...changelogOnly,
        kit: { installed: "2.18.0", latest: null },
      }).problems,
    ).toEqual([
      "releases down",
      "Release notes stop at kit 2.9, but this site runs 2.18.0: newer changes aren't written up here yet (see https://www.meetdream.com/changelog).",
    ]);
    // A 2.9.x patch is covered by the 2.9 entry.
    expect(
      buildKitUpdatesReport({
        ...changelogOnly,
        kit: { installed: "2.9.4", latest: null },
      }).problems,
    ).toEqual(["releases down"]);
  });

  it("with both sources down: no entries, both problems and the page to link", () => {
    const report = buildKitUpdatesReport({
      ...base,
      changelog: { ok: false, problem: "changelog down" },
      releases: { ok: false, problem: "releases down" },
    });
    expect(report.entries).toEqual([]);
    expect(report.matching).toBe(0);
    expect(report.problems).toEqual(["changelog down", "releases down"]);
    expect(report.changelogPage).toBe("https://www.meetdream.com/changelog");
  });

  it("fits the assistant's 8,000-character tool output", () => {
    const long = parseGithubReleases(RELEASES).map((e) => ({
      ...e,
      text: "a fairly long release line ".repeat(200),
    }));
    const many = Array.from({ length: 8 }, () => long).flat();
    for (const limit of [1, 5, 20]) {
      const report = buildKitUpdatesReport({
        ...base,
        args: { limit },
        modules: Array.from({ length: 12 }, (_, i) => ({
          slug: `module-${i}`,
          name: `Module ${i}`,
          version: "1.0.0",
          source: "registry",
          latest: "1.1.0",
          updateAvailable: true as const,
        })),
        changelog: { ok: true, entries: parseChangelogRss(FEED) },
        releases: { ok: true, entries: many },
      });
      expect(report.matching).toBe(
        mergeEntries(parseChangelogRss(FEED), many).length,
      );
      expect(report.entries.length).toBeGreaterThan(0);
      expect(report.entries.length).toBeLessThanOrEqual(limit);
      // What the MCP tool sends (jsonResult pretty-prints).
      expect(JSON.stringify(report, null, 2).length).toBeLessThanOrEqual(
        MAX_REPORT_CHARS,
      );
    }
  });
});
