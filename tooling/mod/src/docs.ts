import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { format, resolveConfig } from "prettier";

import { settingsTabTargets } from "@acme/mod-kit";

import type { LoadedModule } from "./manifests";
import { buildStubs } from "./generate";
import { loadModules } from "./manifests";

/**
 * `pnpm mod docs [slug] [--check]`: writes each module's
 * `.claude/skills/<slug>/reference/facts.generated.md`, the part of a module
 * skill that is derived from code (pages, menus, API routes, tables,
 * notification categories, settings, widgets). Only modules that have a skill
 * folder get one. The URL lists come from the same stub builder `mod sync`
 * uses, so they match what the app serves; the SQL, route and settings parts
 * are a static read of the module's files (best effort, and labeled so).
 */

export function skillDir(mod: LoadedModule): string {
  return path.join(mod.dir, ".claude/skills", mod.manifest.slug);
}

export function factsPath(mod: LoadedModule): string {
  return path.join(skillDir(mod), "reference/facts.generated.md");
}

export function hasSkill(mod: LoadedModule): boolean {
  return existsSync(path.join(skillDir(mod), "SKILL.md"));
}

function walk(dir: string, exts: string[]): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name.startsWith(".")) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p, exts));
    else if (exts.some((x) => ent.name.endsWith(x))) out.push(p);
  }
  return out.sort();
}

const cell = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\n/g, " ");
const code = (s: string) => "`" + s + "`";

function table(head: string[], rows: string[][]): string {
  if (rows.length === 0) return "_None._\n";
  const line = (r: string[]) => `| ${r.map(cell).join(" | ")} |`;
  return (
    [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n") +
    "\n"
  );
}

/** Generated stub path → the URL it serves. */
function stubUrl(stubPath: string): string | null {
  const web = /^apps\/nextjs\/src\/app\/(.+)\/page\.tsx$/.exec(stubPath);
  const native = /^apps\/expo\/src\/app\/(.+)\.tsx$/.exec(stubPath);
  const raw = web?.[1] ?? native?.[1];
  if (!raw || raw.endsWith("_layout") || raw.endsWith("layout")) return null;
  const parts = raw
    .split("/")
    .filter((p) => !/^\(.*\)$/.test(p) && p !== "index");
  return "/" + parts.join("/");
}

interface PageRow {
  url: string;
  component: string;
  entry: string;
  kind: string;
}

export function modulePages(mod: LoadedModule): {
  web: PageRow[];
  native: PageRow[];
} {
  const web: PageRow[] = [];
  const native: PageRow[] = [];
  for (const f of buildStubs([mod])) {
    const url = stubUrl(f.path);
    if (!url) continue;
    const exp = /export \{ (\w+) as default \} from "([^"]+)"/.exec(f.content);
    const isRedirect =
      f.path.includes("[[...rest]]") || f.path.includes("[...rest]");
    const group = [...f.path.matchAll(/\(([a-z]+)\)/g)].at(-1)?.[1] ?? "";
    const row: PageRow = {
      url,
      component: exp?.[1] ?? (isRedirect ? "redirect" : "?"),
      entry: exp?.[2]?.replace(mod.packageName, ".") ?? "",
      kind: isRedirect ? "redirect (old path)" : group,
    };
    (f.path.startsWith("apps/expo/") ? native : web).push(row);
  }
  const byUrl = (a: PageRow, b: PageRow) => a.url.localeCompare(b.url);
  return { web: web.sort(byUrl), native: native.sort(byUrl) };
}

/** `"GET /path"` keys found in the module's server code, by file. */
export function moduleApiRoutes(
  mod: LoadedModule,
): { key: string; file: string }[] {
  const out: { key: string; file: string }[] = [];
  const seen = new Set<string>();
  for (const f of walk(path.join(mod.dir, "src/server"), [".ts", ".tsx"])) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(
      /["'`]((?:GET|POST|PUT|PATCH|DELETE) \/[^"'`\s]*)["'`]\s*:/g,
    )) {
      const key = m[1] ?? "";
      // A full URL (a fetch in a client helper) isn't a route-table key.
      if ((key.split(" ")[1] ?? "").startsWith("/api/")) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ key, file: path.relative(mod.dir, f) });
    }
  }
  const routePath = (r: { key: string }) => r.key.split(" ")[1] ?? "";
  return out.sort(
    (a, b) =>
      routePath(a).localeCompare(routePath(b)) || a.key.localeCompare(b.key),
  );
}

interface SqlTable {
  name: string;
  columns: string[];
  refs: string[];
  policies: string[];
}

/** Split a create-table body on top-level commas. */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of body) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts
    .map((p) =>
      p
        .replace(/--[^\n]*/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

const CONSTRAINT_RE =
  /^(constraint|primary key|unique|check|foreign key|exclude)\b/i;

export function moduleSql(mod: LoadedModule): {
  tables: SqlTable[];
  functions: { name: string; definer: boolean }[];
  schedules: { name: string; cron: string }[];
  categories: { key: string; label: string; audience: string }[];
} {
  const files = walk(path.join(mod.dir, "supabase/migrations"), [".sql"]);
  const tables = new Map<string, SqlTable>();
  const functions = new Map<string, boolean>();
  const schedules = new Map<string, string>();
  const categories = new Map<string, { label: string; audience: string }>();
  const renames = new Map<string, string>();
  const ensure = (name: string) => {
    let t = tables.get(name);
    if (!t) {
      t = { name, columns: [], refs: [], policies: [] };
      tables.set(name, t);
    }
    return t;
  };
  const colName = (def: string) => (def.split(" ")[0] ?? "").replace(/"/g, "");
  const addCol = (t: SqlTable, def: string) => {
    const name = colName(def);
    const type = def
      .split(" ")
      .slice(1)
      .join(" ")
      .replace(/\breferences\b.*$/i, "")
      .replace(
        /\b(default|not null|null|primary key|unique|check|generated|constraint)\b.*$/i,
        "",
      )
      .trim();
    t.columns = t.columns.filter((c) => c.split(" ")[0] !== name);
    t.columns.push(`${name} ${type}`.trim());
    const ref = /references\s+(?:public\.)?(\w+)/i.exec(def);
    if (ref) t.refs.push(`${name} → ${ref[1]}`);
  };

  for (const f of files) {
    const sql = readFileSync(f, "utf8");
    // Statements apply in file order ("drop policy if exists" then "create
    // policy" is the usual idempotent pair), so collect every match with its
    // position first.
    const events: { at: number; run: () => void }[] = [];
    const on = (re: RegExp, run: (m: RegExpMatchArray) => void) => {
      for (const m of sql.matchAll(re))
        events.push({ at: m.index, run: () => run(m) });
    };
    on(
      /create table (?:if not exists )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\);/gi,
      (m) => {
        const t = ensure(m[1] ?? "");
        for (const def of splitTopLevel(m[2] ?? "")) {
          if (CONSTRAINT_RE.test(def)) {
            const fk =
              /foreign key\s*\(([^)]+)\)\s*references\s+(?:public\.)?(\w+)/i.exec(
                def,
              );
            if (fk)
              t.refs.push(`(${(fk[1] ?? "").replace(/\s/g, "")}) → ${fk[2]}`);
            continue;
          }
          addCol(t, def);
        }
      },
    );
    on(
      /alter table (?:only )?(?:if exists )?(?:public\.)?(\w+)\s+add column (?:if not exists )?([^;]+);/gi,
      (m) => {
        const t = tables.get(m[1] ?? "");
        if (!t) return;
        // One statement may add several: "add column a int, add column b text".
        for (const def of splitTopLevel(m[2] ?? "")) {
          addCol(t, def.replace(/^add column (?:if not exists )?/i, ""));
        }
      },
    );
    on(
      /alter table (?:if exists )?(?:public\.)?(\w+)\s+rename to (\w+)/gi,
      (m) => {
        const t = tables.get(m[1] ?? "");
        if (!t) return;
        tables.delete(m[1] ?? "");
        renames.set(m[1] ?? "", m[2] ?? "");
        t.name = m[2] ?? "";
        // The ext_ → mod_ rename also renamed policies (002 migrations).
        if (
          (m[1] ?? "").startsWith("ext_") &&
          (m[2] ?? "").startsWith("mod_")
        ) {
          t.policies = t.policies.map((p) => p.replace(/^"ext_/, '"mod_'));
        }
        tables.set(m[2] ?? "", t);
      },
    );
    on(/drop table (?:if exists )?(?:public\.)?(\w+)/gi, (m) => {
      tables.delete(m[1] ?? "");
    });
    on(
      /create policy\s+"([^"]+)"\s+on\s+(?:public\.)?(\w+)(?:\s+as\s+(\w+))?(?:\s+for\s+(\w+))?(?:\s+to\s+([\w, ]+?))?(?=\s+(?:using|with)|\s*;)/gi,
      (m) => {
        const t = tables.get(m[2] ?? "");
        if (!t) return;
        const bits = [
          m[4]?.toLowerCase() ?? "all",
          m[5] ? `to ${m[5].trim()}` : "",
          m[3]?.toLowerCase() === "restrictive" ? "restrictive" : "",
        ].filter(Boolean);
        t.policies = t.policies.filter((p) => !p.startsWith(`"${m[1]}"`));
        t.policies.push(`"${m[1]}" (${bits.join(", ")})`);
      },
    );
    on(
      /drop policy (?:if exists )?"([^"]+)"\s+on\s+(?:public\.)?(\w+)/gi,
      (m) => {
        const t = tables.get(m[2] ?? "");
        if (t)
          t.policies = t.policies.filter((p) => !p.startsWith(`"${m[1]}"`));
      },
    );
    on(
      /create (?:or replace )?function (?:public\.|private\.)?(\w+)\s*\(([\s\S]*?)\$\$/gi,
      (m) => {
        functions.set(m[1] ?? "", /security definer/i.test(m[2] ?? ""));
      },
    );
    on(/drop function (?:if exists )?(?:public\.|private\.)?(\w+)/gi, (m) => {
      functions.delete(m[1] ?? "");
    });
    on(/kit_register_app_schedule\(\s*'([^']+)'\s*,\s*'([^']+)'/gi, (m) => {
      schedules.set(m[1] ?? "", m[2] ?? "");
    });
    on(/kit_unregister_app_schedule\(\s*'([^']+)'/gi, (m) => {
      schedules.delete(m[1] ?? "");
    });
    on(
      /mod_notifications_register_category\(\s*'([^']+)'\s*,\s*'[^']*'\s*,\s*'([^']*)'(?:\s*,\s*(?:'(?:[^']|'')*'|null))?(?:\s*,\s*'([^']*)')?/gi,
      (m) => {
        categories.set(m[1] ?? "", {
          label: m[2] ?? "",
          audience: m[3] ?? "everyone",
        });
      },
    );
    events.sort((a, b) => a.at - b.at);
    for (const e of events) e.run();
  }
  // Foreign keys written before a rename still name the old table.
  for (const t of tables.values()) {
    t.refs = t.refs.map((r) => {
      const target = r.split(" → ")[1] ?? "";
      const renamed = renames.get(target);
      return renamed ? r.replace(` → ${target}`, ` → ${renamed}`) : r;
    });
  }
  return {
    tables: [...tables.values()].sort((a, b) => a.name.localeCompare(b.name)),
    functions: [...functions.entries()]
      .map(([name, definer]) => ({ name, definer }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    schedules: [...schedules.entries()]
      .map(([name, cron]) => ({ name, cron }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    categories: [...categories.entries()]
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => a.key.localeCompare(b.key)),
  };
}

/** Field names declared in the module's settings file(s), best effort. */
function settingsFields(
  mod: LoadedModule,
): { file: string; fields: string[] }[] {
  const out: { file: string; fields: string[] }[] = [];
  for (const f of walk(path.join(mod.dir, "src/payload"), [".ts"])) {
    const src = readFileSync(f, "utf8");
    if (!/define(Module|Adapter)Settings\(/.test(src)) continue;
    const fields = [
      ...new Set(
        [...src.matchAll(/\bname:\s*"([A-Za-z]\w*)"/g)].map((m) => m[1] ?? ""),
      ),
    ];
    out.push({ file: path.relative(mod.dir, f), fields });
  }
  return out;
}

function mcpTools(mod: LoadedModule): string[] {
  if (!mod.manifest.server.mcp) return [];
  const prefix = mod.manifest.slug.replace(/-/g, "_");
  const re = new RegExp(`["'\`](${prefix}_[a-z0-9_]+)["'\`]`, "g");
  const names = new Set<string>();
  for (const f of walk(path.join(mod.dir, "src/server"), [".ts"])) {
    for (const m of readFileSync(f, "utf8").matchAll(re)) names.add(m[1] ?? "");
  }
  return [...names].sort();
}

export function buildModuleFacts(mod: LoadedModule): string {
  const m = mod.manifest;
  const pkg = JSON.parse(
    readFileSync(path.join(mod.dir, "package.json"), "utf8"),
  ) as {
    exports?: Record<string, unknown>;
  };
  const out: string[] = [];
  out.push(`# ${m.name} (\`${m.slug}\`): generated facts`);
  out.push(
    `<!-- GENERATED by \`pnpm mod docs ${m.slug}\` from the manifest, the generated route stubs and the module's SQL and server files. Do not edit; a stale copy fails \`pnpm test\`. -->`,
  );
  out.push("## Identity");
  out.push(
    table(
      ["Field", "Value"],
      [
        ["Package", code(mod.packageName)],
        ["Version", m.version],
        ["kitCompat", code(m.kitCompat)],
        ["Requires", m.requires.map(code).join(", ") || "none"],
        [
          "Adapter for",
          m.adapters
            ? `${m.adapters.map((a) => code(a.for)).join(", ")} (connector; targets are optional)`
            : m.adapter
              ? code(m.adapter.for)
              : "not an adapter",
        ],
        ...(m.replaces.length > 0
          ? [["Replaces", m.replaces.map(code).join(", ")]]
          : []),
        [
          "Platforms",
          [m.platforms.web && "web", m.platforms.native && "native"]
            .filter(Boolean)
            .join(", "),
        ],
        [
          "Access check",
          m.access.check
            ? code(m.access.check) +
              (m.access.nav ? `, menu: ${code(m.access.nav)}` : "")
            : "none",
        ],
        [
          "Package exports",
          Object.keys(pkg.exports ?? {})
            .sort()
            .map(code)
            .join(", "),
        ],
      ],
    ),
  );

  const pages = modulePages(mod);
  out.push("## Web pages");
  out.push(
    table(
      ["URL", "Component", "Entry", "Area"],
      pages.web.map((p) => [
        code(p.url),
        p.component,
        p.entry && code(p.entry),
        p.kind,
      ]),
    ),
  );
  out.push("## Native screens");
  out.push(
    table(
      ["URL", "Component", "Entry"],
      pages.native.map((p) => [
        code(p.url),
        p.component,
        p.entry && code(p.entry),
      ]),
    ),
  );

  out.push("## Menus (defaults; staff can change them in /admin → Navigation)");
  const navRows: string[][] = [];
  for (const n of m.nav.web) {
    navRows.push([
      "web",
      n.title,
      code(n.href),
      n.icon ?? "",
      String(n.order),
      n.audience,
    ]);
    for (const c of n.children) {
      navRows.push([
        "web (child)",
        c.title,
        code(c.href),
        c.icon ?? "",
        "",
        c.audience,
      ]);
    }
  }
  for (const n of m.nav.native) {
    navRows.push([
      "native",
      n.title,
      code(n.href),
      n.icon ?? "",
      String(n.order),
      n.audience,
    ]);
  }
  out.push(
    table(["Platform", "Title", "Href", "Icon", "Order", "Audience"], navRows),
  );

  out.push(`## API routes (\`/api/mod/${m.slug}/…\`)`);
  out.push(
    `Manifest: routes ${m.server.routes ? "on" : "off"}, publicRoutes ${m.server.publicRoutes ? "on" : "off"}, mcp ${m.server.mcp ? "on" : "off"}, services ${m.server.services ? "on" : "off"}. Keys found in \`src/server\` (static read; whether a key is public depends on which table it's in):\n`,
  );
  out.push(
    table(
      ["Route", "File"],
      moduleApiRoutes(mod).map((r) => [code(r.key), code(r.file)]),
    ),
  );
  const tools = mcpTools(mod);
  if (tools.length > 0) {
    out.push("### MCP tools");
    out.push(tools.map((t) => `- ${code(t)}`).join("\n") + "\n");
  }

  const sql = moduleSql(mod);
  out.push("## Tables (from the module's migrations)");
  if (sql.tables.length === 0) out.push("_None._\n");
  for (const t of sql.tables) {
    out.push(`### ${code(t.name)}`);
    out.push(`- Columns: ${t.columns.map(code).join(", ")}`);
    if (t.refs.length > 0)
      out.push(`- References: ${t.refs.map(code).join(", ")}`);
    out.push(
      `- Policies: ${t.policies.length > 0 ? t.policies.join("; ") : "none (server only)"}`,
    );
    out.push("");
  }
  out.push("## SQL functions");
  out.push(
    table(
      ["Function", "Security"],
      sql.functions.map((f) => [
        code(f.name),
        f.definer ? "definer" : "invoker",
      ]),
    ),
  );
  out.push("## Scheduled jobs");
  out.push(
    table(
      ["Job", "Cron"],
      sql.schedules.map((s) => [code(s.name), code(s.cron)]),
    ),
  );
  out.push("## Notification categories registered");
  out.push(
    table(
      ["Key", "Label", "Audience"],
      sql.categories.map((c) => [code(c.key), c.label, c.audience]),
    ),
  );

  out.push("## Settings, CMS and env");
  const c = m.cms;
  out.push(
    table(
      ["Item", "Value"],
      [
        [
          "Module settings",
          c.hasSettings
            ? "yes (Modules → this module)"
            : c.settingsTabFor
              ? `tab on ${settingsTabTargets(m).map(code).join(", ")}`
              : "no",
        ],
        ["Payload collections", c.collections.map(code).join(", ") || "none"],
        ["Payload globals", c.globals.map(code).join(", ") || "none"],
        ["Payload migrations", String(mod.payloadMigrations.length)],
        ["Admin settings component", m.admin.settingsComponent ? "yes" : "no"],
        ["Admin section", m.admin.section],
        ["Server env", mod.envServerKeys.map(code).join(", ") || "none"],
        ["Client env", mod.envClientKeys.map(code).join(", ") || "none"],
      ],
    ),
  );
  const settings = settingsFields(mod);
  for (const s of settings) {
    out.push(
      `Settings fields in ${code(s.file)} (names found, best effort): ${s.fields.map(code).join(", ")}\n`,
    );
  }

  out.push("## Widgets, slots and admin Home");
  const adminBits = (
    ["attention", "setupSteps", "navBadges", "listStats", "connection"] as const
  ).filter((k) => m.admin[k]);
  out.push(
    table(
      ["Item", "Value"],
      [
        ["Member widget (web)", m.widgets.web ? code(m.widgets.web) : "none"],
        [
          "Member widget (native)",
          m.widgets.native ? code(m.widgets.native) : "none",
        ],
        [
          "Web slots filled",
          Object.entries(m.slots.web)
            .map(([k, v]) => `${code(k)} → ${code(v)}`)
            .join(", ") || "none",
        ],
        [
          "Native slots filled",
          Object.entries(m.slots.native)
            .map(([k, v]) => `${code(k)} → ${code(v)}`)
            .join(", ") || "none",
        ],
        [
          "Admin Home stats",
          m.admin.home.stats
            .map((s) => `${code(s.id)} ${s.label}`)
            .join(", ") || "none",
        ],
        ["Admin Home card", m.admin.home.card ? "yes" : "no"],
        ["Admin providers", adminBits.map(code).join(", ") || "none"],
      ],
    ),
  );
  return out.join("\n");
}

export async function prettyMarkdown(
  text: string,
  file: string,
): Promise<string> {
  const config = (await resolveConfig(file)) ?? {};
  return format(text, { ...config, parser: "markdown", filepath: file });
}

/** Rendered facts for one module (prettier-formatted, ready to write). */
export async function renderModuleFacts(mod: LoadedModule): Promise<string> {
  return prettyMarkdown(buildModuleFacts(mod), factsPath(mod));
}

export async function docs(
  repoRoot: string,
  opts: { slug?: string; check?: boolean } = {},
): Promise<void> {
  const mods = (await loadModules(repoRoot)).filter(
    (e) => !opts.slug || e.manifest.slug === opts.slug,
  );
  if (opts.slug && mods.length === 0) {
    throw new Error(`no installed module "${opts.slug}"`);
  }
  const stale: string[] = [];
  for (const mod of mods) {
    if (!hasSkill(mod)) {
      if (opts.slug) {
        throw new Error(
          `modules/${mod.manifest.slug} has no .claude/skills/${mod.manifest.slug}/SKILL.md yet (see the build-module skill's template).`,
        );
      }
      continue;
    }
    const file = factsPath(mod);
    const next = await renderModuleFacts(mod);
    const prev = existsSync(file) ? readFileSync(file, "utf8") : null;
    if (prev === next) continue;
    if (opts.check) {
      stale.push(path.relative(repoRoot, file));
      continue;
    }
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, next);
    console.log(`mod docs: wrote ${path.relative(repoRoot, file)}`);
  }
  if (stale.length > 0) {
    throw new Error(
      `stale facts, run \`pnpm mod docs\`:\n  ${stale.join("\n  ")}`,
    );
  }
}
