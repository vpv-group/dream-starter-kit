import { readFileSync } from "node:fs";
import type {
  Field,
  SanitizedCollectionConfig,
  SanitizedConfig,
} from "payload";
import { beforeAll, describe, expect, it } from "vitest";

import { ADMIN_SECTIONS } from "@acme/mod-kit";
import { adapterGroupName, settingsGroupName } from "@acme/mod-kit/payload";

/**
 * The admin reads the same everywhere (docs/design/admin-navigation/PLAN.md
 * §14.6): this walks the built Payload config and fails when a collection or
 * global has no description, a collection has no page title, a label isn't
 * Title Case or miscases an acronym, a list sits in an unknown sidebar
 * section, or a short field the list searches isn't indexed.
 *
 * The rules fail only for what the kit ships (its core lists and globals,
 * and its first-party modules). An app's own lists are reported as
 * warnings: they're the app's to fix, and the index rule can need the app's
 * own schema migration, so a kit update shouldn't break the app's tests.
 */

/** Acronyms and brands as Payload's auto-labels would miscase them. */
const MISCASED =
  /\b(Id|Ids|Url|Urls|Sms|Cta|Seo|Api|Linkedin|Youtube|Github|Ai|Mcp|Rss|Ios|Html|Css|Json|Utm|Otp|Sso|Saml)\b/;
const SMALL_WORDS = new Set(
  "a an and as at by for from in into of on or per the to vs with".split(" "),
);

/** Title Case, ignoring small words and anything in parentheses. */
function isTitleCase(label: string): boolean {
  return label
    .replace(/\([^)]*\)/g, "")
    .split(/\s+/)
    .every((word, i) => {
      const w = word.replace(/^[^A-Za-z0-9]+/, "");
      if (!w) return true;
      if (i > 0 && SMALL_WORDS.has(w.toLowerCase())) return true;
      return !/^[a-z]/.test(w);
    });
}

const text = (v: unknown): string | null =>
  typeof v === "string"
    ? v
    : v && typeof v === "object" && "en" in v
      ? String(v.en)
      : null;

interface Labelled {
  path: string;
  label: string;
}

/** Every label a person reads in a form (not checkboxes, which are sentences). */
function labels(fields: Field[], prefix = ""): Labelled[] {
  const out: Labelled[] = [];
  for (const f of fields) {
    const name = "name" in f ? f.name : "";
    const path = name ? `${prefix}${name}` : prefix;
    const hidden =
      "admin" in f && (f.admin as { hidden?: boolean } | undefined)?.hidden;
    const label = "label" in f ? text(f.label) : null;
    if (
      label &&
      !hidden &&
      f.type !== "ui" &&
      f.type !== "checkbox" &&
      !name.startsWith("_")
    ) {
      out.push({ path: path || f.type, label });
    }
    if (hidden) continue;
    if ("fields" in f && Array.isArray(f.fields)) {
      out.push(...labels(f.fields, name ? `${path}.` : prefix));
    }
    if (f.type === "tabs") {
      for (const tab of f.tabs) {
        const tabLabel = text(tab.label);
        if (tabLabel) out.push({ path: `${prefix}[tab]`, label: tabLabel });
        const tabName = "name" in tab ? tab.name : undefined;
        out.push(
          ...labels(tab.fields, tabName ? `${prefix}${tabName}.` : prefix),
        );
      }
    }
    if (f.type === "blocks") {
      for (const block of f.blocks) {
        out.push(...labels(block.fields, `${path}.`));
      }
    }
  }
  return out;
}

/** A field at the top of the data, looking through unnamed tabs and rows. */
function topField(fields: Field[], name: string): Field | undefined {
  for (const f of fields) {
    if ("name" in f && f.name === name) return f;
    if (!("name" in f) && "fields" in f && Array.isArray(f.fields)) {
      const hit = topField(f.fields, name);
      if (hit) return hit;
    }
    if (f.type === "tabs") {
      for (const tab of f.tabs) {
        if ("name" in tab && tab.name) continue;
        const hit = topField(tab.fields, name);
        if (hit) return hit;
      }
    }
  }
  return undefined;
}

/** Payload's own lists, and lists hidden from the sidebar, aren't checked. */
const checked = (slug: string, hidden: unknown) =>
  hidden !== true && (!slug.startsWith("payload-") || slug === "payload-jobs");

/**
 * Lists without a page title of their own: nothing a report links to
 * names it (BUILD.md deviations).
 */
const NO_TITLE = new Set(["reports"]);

const SECTION_LABELS = new Set<string>(
  Object.values(ADMIN_SECTIONS).map((s) => s.label),
);

/**
 * What the kit ships. In the kit's own CI every list and global must be on
 * these lists ("knows what the kit owns", below), so a new kit collection
 * can't slip past the rules by being missing here.
 */
const KIT_MODULES = new Set([
  "billing",
  "billing-adapter-stripe",
  "chat",
  "chat-adapter-sendblue",
  "chat-adapter-slack",
  "dashboard",
  "docs",
  "notifications",
  "reminders",
]);
const KIT_COLLECTIONS = new Set([
  "media",
  "posts",
  "videos",
  "audio",
  "photos",
  "series",
  "lessons",
  "locations",
  "events",
  "categories",
  "tags",
  "tag-groups",
  "space-groups",
  "community-spaces",
  "community-posts",
  "comments",
  "reviews",
  "reports",
  "users",
  "enrollments",
  "feed-tokens",
  "notifications",
  "banners",
  "pages",
  "legal",
  "nav-items",
  "onboarding",
  "kit-modules",
  "forms",
  "form-submissions",
  "payload-jobs",
]);
const KIT_GLOBALS = new Set([
  "site-settings",
  "theme-settings",
  "image-generation-settings",
  "profile-fields",
  "authentication-settings",
  "community-settings",
  "dream-site",
  "native-navigation",
]);

/** The kit's own CI, as scripts/db-advisors-ci.sh tells it apart from an app's. */
const IN_KIT_REPO =
  // eslint-disable-next-line no-restricted-properties -- GitHub Actions' own variable (turbo.json passes it through), not app config
  process.env.GITHUB_REPOSITORY === "vpv-group/dream-starter-kit";

const modSlugOf = (admin: { custom?: unknown }) =>
  (admin.custom as { modSlug?: string } | undefined)?.modSlug;

function kitOwnsCollection(c: SanitizedCollectionConfig): boolean {
  const mod = modSlugOf(c.admin);
  return mod ? KIT_MODULES.has(mod) : KIT_COLLECTIONS.has(c.slug);
}

function kitOwnsGlobal(g: SanitizedConfig["globals"][number]): boolean {
  const mod = modSlugOf(g.admin);
  if (mod) return KIT_MODULES.has(mod);
  return (
    KIT_GLOBALS.has(g.slug) ||
    [...KIT_MODULES].some((m) => g.slug === `mod-${m}-settings`)
  );
}

/**
 * A module's settings are fields on a host collection or global (its
 * `mod_<slug>` group, an adapter's `adapter_<slug>` group): those labels
 * belong to the module, not to the list they sit on.
 */
const KIT_SETTINGS_GROUPS = new Set(
  [...KIT_MODULES].flatMap((m) => [settingsGroupName(m), adapterGroupName(m)]),
);

function kitOwnsField(path: string, listIsKit: boolean): boolean {
  const group = path.split(".")[0] ?? "";
  return /^(mod|adapter)_/.test(group)
    ? KIT_SETTINGS_GROUPS.has(group)
    : listIsKit;
}

interface Problem {
  kit: boolean;
  text: string;
}

/** Fails on the kit's own problems; prints the app's as warnings. */
function expectNoKitProblems(rule: string, problems: Problem[]) {
  const app = problems.filter((p) => !p.kit).map((p) => p.text);
  if (app.length) {
    console.warn(
      `[admin consistency] ${rule} — your app's own lists (not a kit failure, but worth fixing):\n  ${app.join("\n  ")}`,
    );
  }
  expect(problems.filter((p) => p.kit).map((p) => p.text)).toEqual([]);
}

/** Every kit component path (`~/…#Export`) named anywhere in the config. */
function kitComponentPaths(
  value: unknown,
  seen = new Set<unknown>(),
): string[] {
  if (typeof value === "string") {
    return /^~\/[^#\s]+#\w+$/.test(value) ? [value] : [];
  }
  if (!value || typeof value !== "object" || seen.has(value)) return [];
  seen.add(value);
  return Object.values(value).flatMap((v) => kitComponentPaths(v, seen));
}

let config: SanitizedConfig;
let collections: SanitizedCollectionConfig[];

beforeAll(async () => {
  config = await (await import("../payload.config")).default;
  collections = config.collections.filter((c) =>
    checked(c.slug, c.admin.hidden),
  );
}, 120_000);

describe("admin consistency (PLAN §14.6)", () => {
  it("knows Title Case", () => {
    expect(isTitleCase("Price (in cents)")).toBe(true);
    expect(isTitleCase("Footer columns")).toBe(false);
    expect(isTitleCase("Terms of Service")).toBe(true);
  });

  it("knows what the kit owns", () => {
    // Only meaningful in the kit, where nothing belongs to an app.
    if (!IN_KIT_REPO) return;
    expect([
      ...collections.filter((c) => !kitOwnsCollection(c)).map((c) => c.slug),
      ...config.globals
        .filter((g) => checked(g.slug, g.admin.hidden) && !kitOwnsGlobal(g))
        .map((g) => `global ${g.slug}`),
    ]).toEqual([]);
  });

  it("describes every list and settings page", () => {
    expectNoKitProblems("lists and settings pages need a description", [
      ...collections
        .filter((c) => !c.admin.description)
        .map((c) => ({ kit: kitOwnsCollection(c), text: c.slug })),
      ...config.globals
        .filter((g) => checked(g.slug, g.admin.hidden) && !g.admin.description)
        .map((g) => ({ kit: kitOwnsGlobal(g), text: `global ${g.slug}` })),
    ]);
  });

  it("gives every list a page title", () => {
    expectNoKitProblems(
      "lists need a page title (admin.useAsTitle)",
      collections
        .filter(
          (c) =>
            !NO_TITLE.has(c.slug) &&
            (!c.admin.useAsTitle || c.admin.useAsTitle === "id"),
        )
        .map((c) => ({ kit: kitOwnsCollection(c), text: c.slug })),
    );
  });

  it("writes labels in Title Case with acronyms spelled right", () => {
    const bad: Problem[] = [];
    for (const c of collections) {
      const kit = kitOwnsCollection(c);
      for (const l of [text(c.labels.singular), text(c.labels.plural)]) {
        if (l && (!isTitleCase(l) || MISCASED.test(l)))
          bad.push({ kit, text: `${c.slug}: ${l}` });
      }
      for (const f of labels(c.fields)) {
        if (!isTitleCase(f.label) || MISCASED.test(f.label)) {
          bad.push({
            kit: kitOwnsField(f.path, kit),
            text: `${c.slug}.${f.path}: ${f.label}`,
          });
        }
      }
    }
    for (const g of config.globals) {
      if (!checked(g.slug, g.admin.hidden)) continue;
      const kit = kitOwnsGlobal(g);
      const l = text(g.label);
      if (l && !isTitleCase(l))
        bad.push({ kit, text: `global ${g.slug}: ${l}` });
      for (const f of labels(g.fields)) {
        if (!isTitleCase(f.label) || MISCASED.test(f.label)) {
          bad.push({
            kit: kitOwnsField(f.path, kit),
            text: `global ${g.slug}.${f.path}: ${f.label}`,
          });
        }
      }
    }
    expectNoKitProblems(
      "labels need Title Case and acronyms spelled right",
      bad,
    );
  });

  it("puts every list in a sidebar section, or under a parent", () => {
    const bad = collections
      .filter((c) => {
        const group = text(c.admin.group);
        return (
          c.admin.group !== false &&
          !(group && SECTION_LABELS.has(group)) &&
          // A module's own group (its name) is allowed too.
          !modSlugOf(c.admin)
        );
      })
      .map((c) => ({
        kit: kitOwnsCollection(c),
        text: `${c.slug}: ${JSON.stringify(c.admin.group)}`,
      }));
    expectNoKitProblems("lists need a sidebar section or a parent", bad);
  });

  it("indexes the short fields a list searches", () => {
    const bad: Problem[] = [];
    for (const c of collections) {
      const kit = kitOwnsCollection(c);
      for (const name of c.admin.listSearchableFields ?? []) {
        const field = topField(c.fields, name) as
          { type?: string; index?: boolean; unique?: boolean } | undefined;
        // Long text isn't worth a b-tree index (and can outgrow one).
        if (field?.type === "textarea" || field?.type === "richText") continue;
        const indexed =
          field?.index === true ||
          field?.unique === true ||
          c.indexes.some((i) => i.fields.includes(name));
        if (!indexed) bad.push({ kit, text: `${c.slug}.${name}` });
      }
    }
    expectNoKitProblems(
      "fields a list searches need an index (your own schema migration)",
      bad,
    );
  });

  it("has every kit admin component in the generated import map", () => {
    // Payload renders admin components from this file; a missing entry
    // renders nothing. Fix with: pnpm cms:gen-importmap
    const importMap = readFileSync(
      new URL("../app/(payload)/admin/importMap.js", import.meta.url),
      "utf8",
    );
    const paths = [...new Set(kitComponentPaths(config))];
    // The kit names well over a hundred; a walker that finds none checks nothing.
    expect(paths.length).toBeGreaterThan(50);
    expect(paths.filter((path) => !importMap.includes(`"${path}"`))).toEqual(
      [],
    );
  });
});

describe("upload lists", () => {
  // The storage plugin builds a file's `url` from its `filename` (and
  // `prefix`) after the read. A `defaultPopulate` that leaves them out makes
  // every populated upload (rich-text images, hero images) come back with
  // `url: null`, so pages render <img> with no src.
  it("populate what the file URL is built from", () => {
    const has = (c: SanitizedCollectionConfig, name: string) =>
      c.fields.some((f) => "name" in f && f.name === name);
    const missing = config.collections
      // Upload lists are the ones with a `filename` field.
      .filter((c) => has(c, "filename") && c.defaultPopulate)
      .flatMap((c) => {
        const select = c.defaultPopulate as Record<string, unknown>;
        const hasPrefix = has(c, "prefix");
        return ["filename", ...(hasPrefix ? ["prefix"] : [])]
          .filter((key) => select[key] !== true)
          .map((key) => `${c.slug}: ${key}`);
      });
    expect(missing).toEqual([]);
  });
});
