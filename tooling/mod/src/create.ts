import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { KIT_VERSION } from "@acme/config";
import { SLUG_RE, slugToSnake } from "@acme/mod-kit";

import { alignModuleDir, logAlignment, readAlignTargets } from "./align-deps";
import { docs, prettyMarkdown } from "./docs";
import { installWorkspace } from "./install";
import { toAbs } from "./paths";
import { sync } from "./sync";

/**
 * `pnpm mod create <slug>` — scaffold a working module following the
 * canonical kit patterns (manifest, RLS table + drop.sql, validator + hook,
 * web page + widget, native screen, authed ping route, settings screen, unit
 * test). Lock entry stays `source: "local"` (excluded from update checks).
 */
export async function create(repoRoot: string, slug: string): Promise<void> {
  if (!SLUG_RE.test(slug)) {
    throw new Error(
      `"${slug}" isn't a valid slug (lowercase letters, digits and dashes; 2-31 characters; starts with a letter).`,
    );
  }
  const dir = toAbs(repoRoot, `modules/${slug}`);
  if (existsSync(dir)) {
    throw new Error(
      `modules/${slug} already exists. Pick another slug, or remove the folder first.`,
    );
  }
  const snake = slugToSnake(slug);
  const table = `mod_${snake}_items`;
  const title = slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  const pascal = title.replace(/ /g, "");

  const files: Record<string, string> = {
    "module.config.ts": `import { defineModule } from "@acme/mod-kit";

export default defineModule({
  slug: "${slug}",
  name: "${title}",
  version: "1.0.0",
  kitCompat: ">=${KIT_VERSION} <3",
  description: "TODO: describe ${title}.",
  nav: {
    web: [{ title: "${title}", href: "/a/${slug}", order: 100 }],
    native: [{ title: "${title}", href: "/a/${slug}", order: 100 }],
  },
  routes: {
    web: [{ path: "", component: "${pascal}Page" }],
    native: [{ path: "", component: "${pascal}Screen" }],
  },
  widgets: { web: "${pascal}Widget", native: "${pascal}Widget" },
  server: { routes: true },
  database: { tables: ["${table}"] },
  cms: { hasSettings: true },
  // Native packages: list expo-* packages in package.json "dependencies"
  // (\`npx expo install <pkg>\` versions). If the module needs permissions
  // or other native config, ship an app.plugin.js and set:
  // native: { plugin: true },
});
`,
    "package.json": `{
  "name": "@acme/mod-${slug}",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./native": "./src/native/index.ts",
    "./payload": "./src/payload/index.ts",
    "./server": "./src/server/index.ts",
    "./web": "./src/web/index.ts"
  },
  "license": "Apache-2.0",
  "scripts": {
    "clean": "git clean -xdf .cache .turbo node_modules",
    "format": "prettier --check . --ignore-path ../../.gitignore",
    "lint": "eslint --flag unstable_native_nodejs_ts_config",
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@acme/api": "workspace:*",
    "@acme/mod-kit": "workspace:*",
    "@acme/ui": "workspace:*",
    "@acme/ui-native": "workspace:*",
    "@tanstack/react-query": "catalog:",
    "expo-router": "~58.0.30",
    "server-only": "^0.0.1",
    "zod": "catalog:"
  },
  "peerDependencies": {
    "react": "*",
    "react-native": "*"
  },
  "devDependencies": {
    "@acme/eslint-config": "workspace:*",
    "@acme/prettier-config": "workspace:*",
    "@acme/tsconfig": "workspace:*",
    "@payloadcms/db-postgres": "catalog:",
    "@types/react": "catalog:react19",
    "eslint": "catalog:",
    "payload": "catalog:",
    "prettier": "catalog:",
    "react": "catalog:react19",
    "react-native": "0.88.1",
    "react-native-css": "3.0.7",
    "typescript": "catalog:",
    "vitest": "catalog:"
  },
  "prettier": "@acme/prettier-config"
}
`,
    "tsconfig.json": `{
  "extends": "@acme/tsconfig/base.json",
  "compilerOptions": {
    "lib": ["ES2022", "dom", "dom.iterable"],
    "jsx": "preserve",
    "moduleSuffixes": [".ios", ".android", ".native", ""]
  },
  "include": ["src", "tests", "module.config.ts", "nativewind-env.d.ts"],
  "exclude": ["node_modules", "supabase"]
}
`,
    "eslint.config.ts": `import { defineConfig } from "eslint/config";

import { baseConfig } from "@acme/eslint-config/base";
import { reactConfig } from "@acme/eslint-config/react";

export default defineConfig(
  {
    ignores: ["supabase/**", "src/payload/migrations/2*"],
  },
  baseConfig,
  reactConfig,
);
`,
    "vitest.config.ts": `import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
`,
    "nativewind-env.d.ts": `/// <reference types="react-native-css/types" />
`,
    "README.md": `# ${title}

A Dream Starter Kit module. Develop it inside a kit clone; \`pnpm mod sync\`
regenerates the host registries/stubs after any manifest change.
`,
    [`supabase/migrations/001_initial.sql`]: `-- ${title} module · initial schema (owner-scoped, canonical RLS pattern).
create table if not exists public.${table} (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now()
);
create index if not exists ${table}_user_id_idx on public.${table} (user_id);

alter table public.${table} enable row level security;

drop policy if exists "${table}: own" on public.${table};
create policy "${table}: own"
  on public.${table} for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
`,
    "supabase/drop.sql": `-- Teardown for \`pnpm mod remove ${slug}\` (skipped with --keep-data).
drop table if exists public.${table} cascade;
`,
    "src/index.ts": `export * from "./validators/item";
export { useCreateItem, useItems } from "./hooks/use-items";
`,
    "src/validators/item.ts": `import { z } from "zod/v4";

export const createItemSchema = z.object({
  title: z.string().min(1).max(200),
});
export type CreateItemInput = z.infer<typeof createItemSchema>;
`,
    "src/hooks/use-items.ts": `"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

const itemsKey = ["${slug}-items"] as const;

export function useItems() {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: itemsKey,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("${table}")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateItem() {
  const supabase = useSupabase();
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (title: string) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("${table}")
        .insert({ user_id: user.id, title });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: itemsKey }),
  });
}
`,
    "src/web/index.ts": `export { ${pascal}Page } from "./page";
export { ${pascal}Widget } from "./widget";
`,
    "src/web/page.tsx": `"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";
import { Card, CardHeader, CardTitle } from "@acme/ui/card";
import { Input } from "@acme/ui/input";

import { useCreateItem, useItems } from "../index";

export function ${pascal}Page() {
  const items = useItems();
  const createItem = useCreateItem();
  const [title, setTitle] = useState("");

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-6">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void createItem.mutateAsync(title.trim()).then(() => setTitle(""));
        }}
      >
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New item…"
        />
        <Button type="submit" disabled={createItem.isPending}>
          Add
        </Button>
      </form>
      <ul className="grid gap-2">
        {items.data?.map((item) => (
          <li key={item.id}>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{item.title}</CardTitle>
              </CardHeader>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
`,
    "src/web/widget.tsx": `"use client";

import { Card, CardDescription, CardHeader, CardTitle } from "@acme/ui/card";

import { useItems } from "../index";

export function ${pascal}Widget() {
  const items = useItems();
  return (
    <Card>
      <CardHeader>
        <CardDescription>${title}</CardDescription>
        <CardTitle className="text-xl">
          {items.data?.length ?? 0} item(s)
        </CardTitle>
      </CardHeader>
    </Card>
  );
}
`,
    "src/native/index.ts": `export { ${pascal}Screen } from "./screen";
export { ${pascal}Widget } from "./widget";
`,
    "src/native/screen.tsx": `import { FlatList, View } from "react-native";
import { Stack } from "expo-router";

import { Text } from "@acme/ui-native/text";

import { useItems } from "../index";

export function ${pascal}Screen() {
  const items = useItems();
  return (
    <View className="bg-background flex-1 gap-3 p-4">
      <Stack.Screen options={{ title: "${title}" }} />
      <FlatList
        data={items.data ?? []}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <Text className="text-muted-foreground">No items yet.</Text>
        }
        renderItem={({ item }) => (
          <Text className="border-border border-b py-3">{item.title}</Text>
        )}
      />
    </View>
  );
}
`,
    "src/native/widget.tsx": `import { View } from "react-native";

import { Text } from "@acme/ui-native/text";

import { useItems } from "../index";

export function ${pascal}Widget() {
  const items = useItems();
  return (
    <View className="border-border w-full rounded-md border p-3">
      <Text className="text-muted-foreground text-xs">${title}</Text>
      <Text className="text-base font-medium">
        {items.data?.length ?? 0} item(s)
      </Text>
    </View>
  );
}
`,
    "src/payload/index.ts": `export { settings } from "./settings";
`,
    "src/payload/settings.ts": `import { defineModuleSettings } from "@acme/mod-kit/payload";

export const settings = defineModuleSettings({
  slug: "${slug}",
  name: "${title}",
  fields: [
    {
      name: "greeting",
      type: "text",
      defaultValue: "Hello from ${title}!",
      admin: { description: "Returned by GET /api/mod/${slug}/ping." },
    },
  ],
});

export interface ${pascal}Settings extends Record<string, unknown> {
  greeting: string;
}
`,
    "src/server/index.ts": `import "server-only";

import type { ModRouteTable } from "@acme/mod-kit/server";
import { getModuleSettings } from "@acme/mod-kit/payload";

import type { ${pascal}Settings } from "../payload/settings";
import { settings } from "../payload/settings";

/** Authed + rate-limited by the host dispatcher (golden rule #6). */
export const routes: ModRouteTable = {
  "GET /ping": async (_req, ctx) => {
    const s = await getModuleSettings<${pascal}Settings>(
      await ctx.getPayload(),
      settings,
    );
    return Response.json({ ok: true, user: ctx.user.id, greeting: s.greeting });
  },
};
`,
    "tests/item.test.ts": `import { describe, expect, it } from "vitest";

import { createItemSchema } from "../src/validators/item";

describe("createItemSchema", () => {
  it("accepts a title", () => {
    expect(createItemSchema.parse({ title: "hi" }).title).toBe("hi");
  });
  it("rejects an empty title", () => {
    expect(createItemSchema.safeParse({ title: "" }).success).toBe(false);
  });
});
`,
    ".prettierignore": `src/payload/migrations/2*
`,
  };

  // The module's own skill, from the build-module skill's template.
  const template = toAbs(
    repoRoot,
    ".claude/skills/build-module/reference/module-skill-template",
  );
  for (const rel of listFiles(template)) {
    files[`.claude/skills/${slug}/${rel}`] = readFileSync(
      path.join(template, rel),
      "utf8",
    )
      .replaceAll("{{SLUG}}", slug)
      .replaceAll("{{NAME}}", title)
      .replaceAll("{{SNAKE_UPPER}}", snake.toUpperCase())
      .replaceAll("{{SNAKE}}", snake);
  }

  // Placeholders change line lengths, so re-format the skill's markdown.
  for (const rel of Object.keys(files)) {
    if (rel.startsWith(".claude/") && rel.endsWith(".md")) {
      files[rel] = await prettyMarkdown(files[rel] ?? "", path.join(dir, rel));
    }
  }

  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }

  // The template's versions (expo-router, react-native, …) go stale as the
  // app moves on, and a mismatch fails the postinstall check. Move every
  // package the app also declares to the app's own spec first.
  logAlignment([
    {
      slug,
      changes: alignModuleDir(dir, readAlignTargets(repoRoot, { [slug]: dir })),
    },
  ]);

  // Link the new workspace package BEFORE sync — loading the manifest needs
  // @acme/mod-kit resolvable from the new package.
  installWorkspace(repoRoot);
  await sync(repoRoot);
  await docs(repoRoot, { slug });
  console.log(
    `\nScaffolded modules/${slug}. Next: pnpm db:reset && ` +
      `pnpm db:gen-types && pnpm cms:gen-types, then pnpm typecheck. ` +
      `Fill in its skill: modules/${slug}/.claude/skills/${slug}/.`,
  );
}

/** Files under `dir`, relative, sorted ([] when it doesn't exist). */
function listFiles(dir: string, prefix = ""): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const ent of readdirSync(path.join(dir, prefix), {
    withFileTypes: true,
  })) {
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...listFiles(dir, rel));
    else out.push(rel);
  }
  return out.sort();
}
