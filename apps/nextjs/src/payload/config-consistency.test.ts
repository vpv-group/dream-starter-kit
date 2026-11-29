import { readFileSync } from "node:fs";
import type {
  Field,
  SanitizedCollectionConfig,
  SanitizedConfig,
} from "payload";
import { beforeAll, describe, expect, it } from "vitest";

import { ADMIN_SECTIONS } from "@acme/mod-kit";

/**
 * The admin reads the same everywhere (docs/design/admin-navigation/PLAN.md
 * §14.6): this walks the built Payload config and fails when a collection or
 * global has no description, a collection has no page title, a label isn't
 * Title Case or miscases an acronym, a list sits in an unknown sidebar
 * section, or a short field the list searches isn't indexed.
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

  it("describes every list and settings page", () => {
    const missing = [
      ...collections.filter((c) => !c.admin.description).map((c) => c.slug),
      ...config.globals
        .filter((g) => checked(g.slug, g.admin.hidden) && !g.admin.description)
        .map((g) => `global ${g.slug}`),
    ];
    expect(missing).toEqual([]);
  });

  it("gives every list a page title", () => {
    expect(
      collections
        .filter(
          (c) =>
            !NO_TITLE.has(c.slug) &&
            (!c.admin.useAsTitle || c.admin.useAsTitle === "id"),
        )
        .map((c) => c.slug),
    ).toEqual([]);
  });

  it("writes labels in Title Case with acronyms spelled right", () => {
    const bad: string[] = [];
    for (const c of collections) {
      for (const l of [text(c.labels.singular), text(c.labels.plural)]) {
        if (l && (!isTitleCase(l) || MISCASED.test(l)))
          bad.push(`${c.slug}: ${l}`);
      }
      for (const f of labels(c.fields)) {
        if (!isTitleCase(f.label) || MISCASED.test(f.label)) {
          bad.push(`${c.slug}.${f.path}: ${f.label}`);
        }
      }
    }
    for (const g of config.globals) {
      if (!checked(g.slug, g.admin.hidden)) continue;
      const l = text(g.label);
      if (l && !isTitleCase(l)) bad.push(`global ${g.slug}: ${l}`);
      for (const f of labels(g.fields)) {
        if (!isTitleCase(f.label) || MISCASED.test(f.label)) {
          bad.push(`global ${g.slug}.${f.path}: ${f.label}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("puts every list in a sidebar section, or under a parent", () => {
    const bad = collections
      .filter((c) => {
        const group = text(c.admin.group);
        return c.admin.group !== false && !(group && SECTION_LABELS.has(group));
      })
      .map((c) => `${c.slug}: ${JSON.stringify(c.admin.group)}`);
    // A module's own group (its name) is allowed too.
    const moduleGroups = bad.filter((b) => !b.includes("mod-"));
    expect(moduleGroups).toEqual([]);
  });

  it("indexes the short fields a list searches", () => {
    const bad: string[] = [];
    for (const c of collections) {
      for (const name of c.admin.listSearchableFields ?? []) {
        const field = topField(c.fields, name) as
          { type?: string; index?: boolean; unique?: boolean } | undefined;
        // Long text isn't worth a b-tree index (and can outgrow one).
        if (field?.type === "textarea" || field?.type === "richText") continue;
        const indexed =
          field?.index === true ||
          field?.unique === true ||
          c.indexes.some((i) => i.fields.includes(name));
        if (!indexed) bad.push(`${c.slug}.${name}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("has every kit admin component in the generated import map", () => {
    // Payload renders admin components from this file; a missing entry
    // renders nothing. Fix with: pnpm with-env payload generate:importmap
    // (from apps/nextjs).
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
