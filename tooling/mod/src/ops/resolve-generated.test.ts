import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { findRepoRoot } from "../paths";
import {
  CONFLICTS_DIR,
  isGeneratedFile,
  keepAppSide,
  mergeJson,
  mergeMigrationIndex,
  mergePackageJson,
  mergePins,
  nameDiffHeaders,
  PAYLOAD_MIGRATIONS_INDEX,
  resolveGeneratedConflicts,
  splitConflicts,
} from "./resolve-generated";

const git = (cwd: string, args: string[]) =>
  execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();

function write(root: string, file: string, text: string) {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
}

describe("generated-file conflicts", () => {
  it("knows which files are regenerated", () => {
    expect(isGeneratedFile("pnpm-lock.yaml")).toBe(true);
    expect(isGeneratedFile("packages/cms/src/payload-types.ts")).toBe(true);
    expect(isGeneratedFile("apps/nextjs/src/mod/lock.generated.ts")).toBe(true);
    expect(isGeneratedFile("apps/nextjs/src/app/page.tsx")).toBe(false);
    expect(
      isGeneratedFile("apps/nextjs/src/app/(payload)/admin/importMap.js"),
    ).toBe(true);
    expect(splitConflicts(["pnpm-lock.yaml", "README.md"])).toEqual({
      generated: ["pnpm-lock.yaml"],
      manual: ["README.md"],
    });
  });

  it("takes the release's side of generated files and leaves the rest", () => {
    const root = mkdtempSync(path.join(tmpdir(), "resolve-gen-"));
    git(root, ["init", "-q", "-b", "main"]);
    git(root, ["config", "user.email", "t@t"]);
    git(root, ["config", "user.name", "t"]);
    write(root, "pnpm-lock.yaml", "base\n");
    write(root, "README.md", "base\n");
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "base"]);
    git(root, ["checkout", "-qb", "release"]);
    write(root, "pnpm-lock.yaml", "release\n");
    write(root, "README.md", "release\n");
    git(root, ["commit", "-qam", "release"]);
    git(root, ["checkout", "-q", "main"]);
    write(root, "pnpm-lock.yaml", "mine\n");
    write(root, "README.md", "mine\n");
    git(root, ["commit", "-qam", "mine"]);
    expect(() => git(root, ["merge", "-q", "release"])).toThrow();

    expect(resolveGeneratedConflicts(root)).toEqual({
      resolved: ["pnpm-lock.yaml"],
      remaining: ["README.md"],
    });
    expect(readFileSync(path.join(root, "pnpm-lock.yaml"), "utf8")).toBe(
      "release\n",
    );
    expect(readFileSync(path.join(root, "README.md"), "utf8")).toContain(
      "<<<<<<<",
    );
  });

  it("merges the Payload migrations index: both sides' migrations, in order", () => {
    const index = (...names: string[]) =>
      mergeMigrationIndex(
        "",
        names.map((n) => `name: '${n}',`).join("\n"),
        "",
        () => true,
      );
    const base = index("20260101_a");
    const ours = index("20260101_a", "20260301_app_only");
    const theirs = index("20260101_a", "20260201_kit_new");
    const merged = mergeMigrationIndex(base, ours, theirs, () => true);
    expect([...merged.matchAll(/name: '([^']+)'/g)].map((m) => m[1])).toEqual([
      "20260101_a",
      "20260201_kit_new",
      "20260301_app_only",
    ]);
    expect(merged).toContain(
      "import * as migration_20260201_kit_new from './20260201_kit_new';",
    );
    // A migration whose file is gone from the merged tree is left out.
    expect(
      mergeMigrationIndex("", index("gone", "kept"), "", (n) => n !== "gone"),
    ).not.toContain("'gone'");
  });

  // meet-dream had removed kit migrations from its index; the release then
  // changed one of their files, which git leaves in the tree (modify/delete).
  it("keeps out a migration either side removed, even if its file is back", () => {
    const index = (...names: string[]) =>
      names.map((n) => `name: '${n}',`).join("\n");
    const base = index(
      "20260101_kept",
      "20260201_app_removed",
      "20260301_kit_removed",
    );
    const ours = index(
      "20260101_kept",
      "20260301_kit_removed",
      "20260401_app_new",
    );
    const theirs = index(
      "20260101_kept",
      "20260201_app_removed",
      "20260501_kit_new",
    );
    const merged = mergeMigrationIndex(base, ours, theirs, () => true);
    expect([...merged.matchAll(/name: '([^']+)'/g)].map((m) => m[1])).toEqual([
      "20260101_kept",
      "20260401_app_new",
      "20260501_kit_new",
    ]);
  });

  it("merges migration pins: the app's stay, the release's win on a tie", () => {
    const pin = (version: string) => ({
      version,
      sha256: version,
      target: `${version}.sql`,
    });
    expect(
      mergePins(
        { pins: { "app/001.sql": pin("1"), "chat/001.sql": pin("2") } },
        { pins: { "chat/001.sql": pin("3"), "chat/008.sql": pin("4") } },
      ),
    ).toEqual({
      pins: {
        "app/001.sql": pin("1"),
        "chat/001.sql": pin("3"),
        "chat/008.sql": pin("4"),
      },
    });
  });

  it("resolves a conflicted migrations index and pins file in a real merge", () => {
    const root = mkdtempSync(path.join(tmpdir(), "resolve-lists-"));
    git(root, ["init", "-q", "-b", "main"]);
    git(root, ["config", "user.email", "t@t"]);
    git(root, ["config", "user.name", "t"]);
    const dir = path.dirname(PAYLOAD_MIGRATIONS_INDEX);
    const index = (...names: string[]) =>
      mergeMigrationIndex(
        "",
        names.map((n) => `name: '${n}',`).join("\n"),
        "",
        () => true,
      );
    const pins = (...keys: string[]) =>
      `${JSON.stringify({ pins: Object.fromEntries(keys.map((k) => [k, { version: k, sha256: k, target: k }])) }, null, 2)}\n`;
    write(root, `${dir}/20260101_base.ts`, "base\n");
    write(root, `${dir}/20260115_removed.ts`, "removed\n");
    write(
      root,
      PAYLOAD_MIGRATIONS_INDEX,
      index("20260101_base", "20260115_removed"),
    );
    write(root, "modules/.mod-lock.json", pins("base/001.sql"));
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "base"]);
    git(root, ["checkout", "-qb", "release"]);
    write(root, `${dir}/20260201_kit.ts`, "kit\n");
    // The release changes a migration the app has removed.
    write(root, `${dir}/20260115_removed.ts`, "removed, reformatted\n");
    write(
      root,
      PAYLOAD_MIGRATIONS_INDEX,
      index("20260101_base", "20260115_removed", "20260201_kit"),
    );
    write(root, "modules/.mod-lock.json", pins("base/001.sql", "chat/008.sql"));
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "release"]);
    git(root, ["checkout", "-q", "main"]);
    write(root, `${dir}/20260301_app.ts`, "app\n");
    // The app removed a kit migration: its file and its index entry.
    rmSync(path.join(root, dir, "20260115_removed.ts"));
    write(
      root,
      PAYLOAD_MIGRATIONS_INDEX,
      index("20260101_base", "20260301_app"),
    );
    write(root, "modules/.mod-lock.json", pins("base/001.sql", "crm/001.sql"));
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "mine"]);
    expect(() => git(root, ["merge", "-q", "release"])).toThrow();

    const result = resolveGeneratedConflicts(root);
    // The removed migration's file is a modify/delete conflict, for a person;
    // the index must not list it either way.
    expect(result.remaining).toEqual([`${dir}/20260115_removed.ts`]);
    expect(result.resolved.sort()).toEqual(
      [PAYLOAD_MIGRATIONS_INDEX, "modules/.mod-lock.json"].sort(),
    );
    const merged = readFileSync(
      path.join(root, PAYLOAD_MIGRATIONS_INDEX),
      "utf8",
    );
    expect([...merged.matchAll(/name: '([^']+)'/g)].map((m) => m[1])).toEqual([
      "20260101_base",
      "20260201_kit",
      "20260301_app",
    ]);
    expect(
      Object.keys(
        (
          JSON.parse(
            readFileSync(path.join(root, "modules/.mod-lock.json"), "utf8"),
          ) as { pins: object }
        ).pins,
      ),
    ).toEqual(["base/001.sql", "chat/008.sql", "crm/001.sql"]);
  });

  // A conflicted package.json is common in an app's kit update, and any
  // `pnpm -F …` command refuses to start while one has markers in it
  // (ERR_PNPM_JSON_PARSE): module-ops.yml must run the resolver without pnpm.
  it("is run by module-ops.yml without going through pnpm", () => {
    const workflow = readFileSync(
      path.join(findRepoRoot(), ".github/workflows/module-ops.yml"),
      "utf8",
    );
    const lines = workflow
      .split("\n")
      .filter(
        (l) => l.includes("resolve-generated") && !l.trim().startsWith("#"),
      );
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).not.toMatch(/\bpnpm\b/);
      expect(line).toContain(
        "tsx tooling/mod/src/cli.ts ops resolve-generated",
      );
    }
  });
});

describe("finishing a conflicted merge without markers", () => {
  it("merges package.json key by key: the release wins versions, the app keeps its own", () => {
    const base = JSON.stringify({
      name: "app",
      scripts: { dev: "next dev" },
      dependencies: { next: "16.0.0", zod: "4.0.0" },
    });
    const ours = JSON.stringify({
      name: "my-app",
      scripts: { dev: "next dev --turbo" },
      dependencies: { next: "16.0.1", zod: "4.0.0", intercom: "1.0.0" },
    });
    const theirs = JSON.stringify({
      name: "app",
      scripts: { dev: "next dev", lint: "eslint" },
      dependencies: { next: "16.1.0", zod: "4.1.0" },
    });
    expect(JSON.parse(mergePackageJson(base, ours, theirs))).toEqual({
      name: "my-app",
      scripts: { dev: "next dev --turbo", lint: "eslint" },
      dependencies: { next: "16.1.0", zod: "4.1.0", intercom: "1.0.0" },
    });
  });

  it("drops a key one side removed and the other left alone", () => {
    expect(mergeJson({ a: 1, b: 2 }, { a: 1 }, { a: 1, b: 2, c: 3 })).toEqual({
      a: 1,
      c: 3,
    });
  });

  it("keeps the app's side, records the release's change and leaves no markers", () => {
    const root = mkdtempSync(path.join(tmpdir(), "keep-app-"));
    git(root, ["init", "-q", "-b", "main"]);
    git(root, ["config", "user.email", "t@t"]);
    git(root, ["config", "user.name", "t"]);
    write(root, "layout.tsx", "one\ntwo\nthree\n");
    write(root, "release.yml", "base\n");
    write(root, "package.json", '{"name":"app","dependencies":{"a":"1"}}\n');
    git(root, ["add", "-A"]);
    git(root, ["commit", "-qm", "base"]);
    git(root, ["checkout", "-qb", "release"]);
    write(root, "layout.tsx", "one\nTWO (kit)\nthree\n");
    write(root, "release.yml", "kit change\n");
    write(root, "package.json", '{"name":"app","dependencies":{"a":"2"}}\n');
    git(root, ["commit", "-qam", "release"]);
    git(root, ["checkout", "-q", "main"]);
    write(root, "layout.tsx", "one\nTWO (app)\nthree\n");
    git(root, ["rm", "-q", "release.yml"]);
    write(
      root,
      "package.json",
      '{"name":"app","dependencies":{"a":"1","b":"1"}}\n',
    );
    git(root, ["commit", "-qam", "mine"]);
    try {
      git(root, ["merge", "release"]);
    } catch {
      // conflicts expected
    }
    const { remaining } = resolveGeneratedConflicts(root);
    const { merged, kept } = keepAppSide(root, remaining);

    expect(merged).toEqual(["package.json"]);
    expect(kept.sort()).toEqual(["layout.tsx", "release.yml"]);
    expect(git(root, ["diff", "--name-only", "--diff-filter=U"])).toBe("");
    expect(readFileSync(path.join(root, "layout.tsx"), "utf8")).toBe(
      "one\nTWO (app)\nthree\n",
    );
    expect(existsSync(path.join(root, "release.yml"))).toBe(false);
    expect(
      JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")),
    ).toEqual({ name: "app", dependencies: { a: "2", b: "1" } });

    const patch = readFileSync(
      path.join(root, CONFLICTS_DIR, "layout.tsx.patch"),
      "utf8",
    );
    expect(patch).toContain("--- a/layout.tsx");
    expect(patch).toContain("+TWO (kit)");
    // The record applies to the base version of the file.
    expect(
      readFileSync(path.join(root, CONFLICTS_DIR, "release.yml.patch"), "utf8"),
    ).toContain("+kit change");
    rmSync(root, { recursive: true, force: true });
  });
});

describe("nameDiffHeaders", () => {
  const diff = [
    "diff --git a/a b/b",
    "index 1111111..2222222 100644",
    "--- a/a",
    "+++ b/b",
    "@@ -1 +1 @@",
    "--- a/a",
    "+++ b/b",
  ].join("\n");

  it("names the file in each header, even when its path holds a/a or b/b", () => {
    const file = "apps/nextjs/src/lib/db/bootstrap-core.ts";
    const out = nameDiffHeaders(diff, file).split("\n");
    expect(out.slice(0, 4)).toEqual([
      `diff --git a/${file} b/${file}`,
      "index 1111111..2222222 100644",
      `--- a/${file}`,
      `+++ b/${file}`,
    ]);
    // A changed line that reads like a header stays as it is.
    expect(out.slice(5)).toEqual(["--- a/a", "+++ b/b"]);
    const odd = "data/a/b/b.json";
    expect(nameDiffHeaders(diff, odd).split("\n")[0]).toBe(
      `diff --git a/${odd} b/${odd}`,
    );
  });

  it("applies with git apply", () => {
    const root = mkdtempSync(path.join(tmpdir(), "headers-"));
    try {
      const file = "lib/db/bootstrap.ts";
      mkdirSync(path.join(root, "lib/db"), { recursive: true });
      writeFileSync(path.join(root, "a"), "one\n");
      writeFileSync(path.join(root, "b"), "two\n");
      let raw = "";
      try {
        execFileSync("git", ["diff", "--no-index", "--", "a", "b"], {
          cwd: root,
          encoding: "utf8",
        });
      } catch (err) {
        raw = String((err as { stdout?: string }).stdout ?? "");
      }
      writeFileSync(path.join(root, file), "one\n");
      writeFileSync(path.join(root, "p.patch"), nameDiffHeaders(raw, file));
      execFileSync("git", ["apply", "p.patch"], { cwd: root });
      expect(readFileSync(path.join(root, file), "utf8")).toBe("two\n");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
