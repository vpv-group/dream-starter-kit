import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { factsPath, hasSkill, renderModuleFacts } from "./docs";
import { loadModules } from "./manifests";
import { findRepoRoot } from "./paths";

/**
 * Every installed module that ships a skill keeps its generated facts in step
 * with its manifest, stubs and SQL (`pnpm mod docs` rewrites them). Strict for
 * modules that come with the kit; for a module installed from elsewhere a
 * stale copy is the module author's to fix, so it only warns.
 */
describe("module skill facts", async () => {
  const root = findRepoRoot(process.cwd());
  const lock = JSON.parse(readFileSync(`${root}/modules.lock`, "utf8")) as {
    modules: Record<string, { installedVia?: string }>;
  };
  const mods = (await loadModules(root)).filter(hasSkill);

  it.each(mods.map((m) => [m.manifest.slug, m] as const))(
    "%s facts are current",
    async (slug, mod) => {
      const expected = await renderModuleFacts(mod);
      let actual = "";
      try {
        actual = readFileSync(factsPath(mod), "utf8");
      } catch {
        // missing: treated as stale below
      }
      if (actual === expected) return;
      const bundled = lock.modules[slug]?.installedVia === "preinstalled";
      const msg = `modules/${slug}: stale .claude/skills/${slug}/reference/facts.generated.md (run \`pnpm mod docs ${slug}\`)`;
      if (bundled) expect.fail(msg);
      console.warn(msg);
    },
  );
});
