#!/usr/bin/env node
/**
 * Refresh vendored @plate/editor-ai into src/web/plate without scaffolding a
 * new Next app. Fetches the Plate registry recursively, writes files, then
 * re-applies kit UI adapters + server AI import rewrites.
 *
 * Usage: pnpm --filter @acme/mod-notes plate:sync
 */
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const modRoot = join(here, "..");
const plateRoot = join(modRoot, "src/web/plate");
const REGISTRY = "https://platejs.org/r";

const seen = new Set();

async function fetchItem(nameOrUrl) {
  const url = nameOrUrl.startsWith("http")
    ? nameOrUrl
    : `${REGISTRY}/${nameOrUrl.replace(/^@plate\//, "")}.json`;
  if (seen.has(url)) return null;
  seen.add(url);
  const res = await fetch(url);
  if (!res.ok) {
    console.warn("skip", url, res.status);
    return null;
  }
  return res.json();
}

function resolveTarget(file) {
  const target = file.target || file.path || "";
  // Skip Next app page scaffolds — Notes mounts via module routes.
  if (
    target.includes("app/editor/page") ||
    target.endsWith("app/editor/page.tsx") ||
    /(^|\/)tsconfig\.json$/.test(target) ||
    /(^|\/)components\.json$/.test(target)
  ) {
    return null;
  }
  let rel = target
    .replace(/^@components\//, "components/")
    .replace(/^@\/registry\/ui\//, "components/ui/")
    .replace(/^@\/registry\/components\//, "components/")
    .replace(/^@\/registry\/lib\//, "lib/")
    .replace(/^@\/registry\/hooks\//, "hooks/")
    .replace(/^@\/registry\/blocks\//, "blocks/")
    .replace(/^@\/components\//, "components/")
    .replace(/^@\/lib\//, "lib/")
    .replace(/^@\/hooks\//, "hooks/")
    .replace(/^src\/registry\/blocks\//, "blocks/")
    .replace(/^src\/registry\/components\//, "components/")
    .replace(/^src\/registry\/ui\//, "components/ui/")
    .replace(/^src\/registry\/lib\//, "lib/")
    .replace(/^src\/registry\/hooks\//, "hooks/");

  // API routes from Plate → module server vendor tree
  if (
    target.includes("app/api/ai/") ||
    target.includes("api/ai/command") ||
    target.includes("api/ai/copilot")
  ) {
    if (target.includes("copilot")) {
      return join(modRoot, "src/server/ai/copilot/route.ts");
    }
    if (target.includes("command")) {
      // Prefer directory layout we already use
      const base = join(modRoot, "src/server/ai/command");
      if (target.includes("prompt")) {
        const name = target.split("/").pop();
        return join(base, "prompt", name);
      }
      if (target.endsWith("route.ts")) return join(base, "route.ts");
      const name = target.split("/").pop();
      return join(base, name);
    }
  }

  if (!rel || rel.includes("..")) return null;
  return join(plateRoot, rel);
}

function rewriteRegistryImports(source, filePath) {
  // Convert @/registry and @/components imports to relative paths within plate.
  const fromDir = dirname(filePath);
  const map = [
    ["@/registry/ui/", join(plateRoot, "components/ui/")],
    ["@/registry/components/", join(plateRoot, "components/")],
    ["@/registry/lib/", join(plateRoot, "lib/")],
    ["@/registry/hooks/", join(plateRoot, "hooks/")],
    ["@/registry/blocks/", join(plateRoot, "blocks/")],
    ["@/components/", join(plateRoot, "components/")],
    ["@/lib/", join(plateRoot, "lib/")],
    ["@/hooks/", join(plateRoot, "hooks/")],
  ];

  let out = source;
  for (const [prefix, absBase] of map) {
    // Escape every RegExp metacharacter (incl. `\`) before interpolating.
    const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(from\\s+)(['"])${escaped}([^'"]+)\\2`, "g");
    out = out.replace(re, (_m, fromKw, quote, rest) => {
      const abs = join(absBase, rest);
      let rel = relative(fromDir, abs).replace(/\\/g, "/");
      if (!rel.startsWith(".")) rel = `./${rel}`;
      // Drop extension from import path
      rel = rel.replace(/\.tsx?$/, "");
      return `${fromKw}${quote}${rel}${quote}`;
    });
  }
  // Prefer kit cn / utils
  out = out.replace(/from (['"])@\/lib\/utils\1/g, 'from "@acme/ui"');
  return out;
}

async function installItem(nameOrUrl) {
  const item = await fetchItem(nameOrUrl);
  if (!item) return;

  for (const dep of item.registryDependencies || []) {
    await installItem(dep);
  }

  for (const file of item.files || []) {
    if (!file.content) continue;
    const dest = resolveTarget(file);
    if (!dest) {
      console.log("skip file", file.target || file.path);
      continue;
    }
    mkdirSync(dirname(dest), { recursive: true });
    let content = rewriteRegistryImports(file.content, dest);
    content = withTsNocheck(content);
    writeFileSync(dest, content);
    console.log("wrote", relative(modRoot, dest));
  }
}

/** Vendored Plate is synced as-is; kit typecheck stays on adapters only. */
function withTsNocheck(source) {
  if (source.includes("@ts-nocheck")) return source;
  if (
    /^['"]use client['"]/.test(source) ||
    /^['"]use server['"]/.test(source)
  ) {
    const nl = source.indexOf("\n");
    return `${source.slice(0, nl)}\n// @ts-nocheck${source.slice(nl)}`;
  }
  return `// @ts-nocheck\n${source}`;
}

function restoreKitUi() {
  const r = spawnSync("bash", [join(plateRoot, "adapters/restore-kit-ui.sh")], {
    cwd: plateRoot,
    stdio: "inherit",
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function rewriteServerAiImports() {
  const aiRoot = join(modRoot, "src/server/ai");
  const mapByDepth = {
    0: {
      "@/registry/components/editor/use-chat":
        "../../../web/plate/components/editor/use-chat",
      "@/registry/components/editor/editor-base-kit":
        "../../../web/plate/components/editor/editor-base-kit",
      "@/registry/lib/markdown-joiner-transform":
        "../../../web/plate/lib/markdown-joiner-transform",
    },
    1: {
      "@/registry/components/editor/use-chat":
        "../../../../web/plate/components/editor/use-chat",
    },
  };

  function walk(dir, depth) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p, depth + 1);
      else if (name.endsWith(".ts") || name.endsWith(".tsx")) {
        let text = readFileSync(p, "utf8");
        const orig = text;
        const map = depth >= 1 ? mapByDepth[1] : mapByDepth[0];
        for (const [from, to] of Object.entries(map)) {
          text = text.replaceAll(`from '${from}'`, `from '${to}'`);
          text = text.replaceAll(`from "${from}"`, `from "${to}"`);
        }
        text = rewriteRegistryImports(text, p);
        if (text !== orig) {
          writeFileSync(p, text);
          console.log("rewrote imports", relative(modRoot, p));
        }
      }
    }
  }

  walk(aiRoot, 0);
}

console.log("Fetching @plate/editor-ai registry tree…");
await installItem("editor-ai");
// Also pull dedicated AI API item if not already included
await installItem("ai-api");
restoreKitUi();
rewriteServerAiImports();
console.log("plate:sync complete");
