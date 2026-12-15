import { describe, expect, it } from "vitest";

import { defineModule, memberWidgets } from "./manifest";
import {
  appSegments,
  lintModuleSql,
  routeBase,
  slugToSnake,
  tablePrefix,
  validateManifest,
  validateManifestSet,
} from "./validate";

const base = {
  name: "Demo",
  version: "1.0.0",
  kitCompat: ">=2.0.0 <3",
};

describe("naming helpers", () => {
  it("converts slugs to table prefixes", () => {
    expect(slugToSnake("chat-plus")).toBe("chat_plus");
    expect(tablePrefix("chat-plus")).toBe("mod_chat_plus");
  });
});

describe("validateManifest", () => {
  it("accepts a well-formed manifest", () => {
    const m = defineModule({
      ...base,
      slug: "chat",
      requires: ["notifications"],
      database: { tables: ["mod_chat_threads", "mod_chat_messages"] },
      server: { routes: true, edgeFunctions: ["chat-digest"] },
      cms: { hasSettings: true },
    });
    expect(validateManifest(m)).toEqual([]);
  });

  it("needs admin.components for an assistant", () => {
    const m = defineModule({
      ...base,
      slug: "helper",
      admin: { assistant: { component: "Assistant", composer: "Composer" } },
    });
    expect(m.admin.assistant?.label).toBe("Assistant");
    expect(
      validateManifest(m).some((e) => e.includes("needs admin.components")),
    ).toBe(true);
  });

  it("checks the connections a module declares", () => {
    const ok = defineModule({
      ...base,
      slug: "texts",
      admin: {
        connections: [
          { id: "api-key", name: "Texts", uses: "SMS", envVars: ["TEXTS_KEY"] },
        ],
      },
    });
    expect(ok.admin.connections[0]).toMatchObject({
      category: "integrations",
      required: false,
      check: false,
    });
    expect(validateManifest(ok)).toEqual([]);

    const bad = defineModule({
      ...base,
      slug: "texts",
      admin: {
        connections: [
          { id: "a", name: "A", uses: "x", check: true },
          { id: "a", name: "A", uses: "x" },
        ],
      },
    });
    const errors = validateManifest(bad);
    expect(errors.some((e) => e.includes("ids must be unique"))).toBe(true);
    expect(errors.some((e) => e.includes("nothing could report"))).toBe(true);
    expect(() =>
      defineModule({
        ...base,
        slug: "texts",
        admin: {
          connections: [
            { id: "a", name: "A", uses: "x", envVars: ["lower_case"] },
          ],
        },
      }),
    ).toThrow();
  });

  it("requires the access check to be one of the module's own SQL functions", () => {
    const ok = defineModule({
      ...base,
      slug: "crm",
      access: { check: "mod_crm_access_ok" },
    });
    expect(validateManifest(ok)).toEqual([]);
    const bad = defineModule({
      ...base,
      slug: "crm",
      access: { check: "is_admin" },
    });
    expect(validateManifest(bad)[0]).toContain("access.check");
  });

  it("requires a nav entry's check to be one of the module's own SQL functions", () => {
    const nav = (check: string) =>
      defineModule({
        ...base,
        slug: "crm",
        nav: {
          web: [
            {
              title: "CRM",
              href: "/a/crm",
              children: [{ title: "Partners", href: "/a/crm/partner", check }],
            },
          ],
        },
        routes: {
          web: [
            { path: "", component: "CrmPage" },
            { path: "partner", component: "CrmPartnerPage" },
          ],
        },
      });
    expect(
      validateManifest(nav("mod_crm_can_manage_partners")).filter((e) =>
        e.includes("check"),
      ),
    ).toEqual([]);
    expect(
      validateManifest(nav("partners_enabled")).some((e) =>
        e.includes('check "partners_enabled"'),
      ),
    ).toBe(true);
  });

  it("rejects tables outside the module's prefix", () => {
    const m = defineModule({
      ...base,
      slug: "chat",
      database: { tables: ["chat_threads", "mod_billing_x"] },
    });
    const errors = validateManifest(m);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('"chat_threads"');
  });

  it("rejects cms slugs outside the prefix and double-declared settings", () => {
    const m = defineModule({
      ...base,
      slug: "billing",
      cms: {
        collections: ["plans"],
        globals: ["mod-billing-settings"],
        hasSettings: true,
      },
    });
    const errors = validateManifest(m);
    expect(errors.some((e) => e.includes('"plans"'))).toBe(true);
    expect(errors.some((e) => e.includes("implicit via cms.hasSettings"))).toBe(
      true,
    );
  });

  it("accepts an adapter that contributes a settings tab to a required target", () => {
    const m = defineModule({
      ...base,
      slug: "chat-adapter-slack",
      requires: ["chat"],
      cms: { settingsTabFor: "chat" },
    });
    expect(validateManifest(m)).toEqual([]);
  });

  it("rejects settingsTabFor whose target isn't a required dep", () => {
    const m = defineModule({
      ...base,
      slug: "chat-adapter-slack",
      cms: { settingsTabFor: "chat" },
    });
    expect(
      validateManifest(m).some((e) => e.includes("must be listed in requires")),
    ).toBe(true);
  });

  it("rejects settingsTabFor combined with hasSettings", () => {
    const m = defineModule({
      ...base,
      slug: "chat-adapter-slack",
      requires: ["chat"],
      cms: { settingsTabFor: "chat", hasSettings: true },
    });
    expect(
      validateManifest(m).some((e) => e.includes("mutually exclusive")),
    ).toBe(true);
  });

  it("rejects unprefixed edge functions and self-requires", () => {
    const m = defineModule({
      ...base,
      slug: "reminders",
      requires: ["reminders"],
      server: { edgeFunctions: ["process-reminders"] },
    });
    const errors = validateManifest(m);
    expect(errors.some((e) => e.includes('"process-reminders"'))).toBe(true);
    expect(errors.some((e) => e.includes("cannot require itself"))).toBe(true);
  });

  it("rejects reserved web mounts and unknown native mounts", () => {
    const m = defineModule({
      ...base,
      slug: "demo",
      routes: {
        web: [{ path: "", component: "C", mount: "/admin/tools" }],
        native: [{ path: "", component: "C", mount: "settings" }],
      },
    });
    const errors = validateManifest(m);
    expect(errors.some((e) => e.includes("reserved core route"))).toBe(true);
    expect(errors.some((e) => e.includes('native mount "settings"'))).toBe(
      true,
    );
  });

  it("keeps /embed for embed routes, each under its own /embed/<slug>", () => {
    const ok = defineModule({
      ...base,
      slug: "demo",
      routes: {
        web: [
          { path: "", component: "C", area: "embed" },
          { path: "", component: "D", area: "embed", mount: "/embed/demo/x" },
        ],
      },
    });
    expect(validateManifest(ok)).toEqual([]);
    const wrongSlug = defineModule({
      ...base,
      slug: "demo",
      routes: {
        web: [
          { path: "", component: "C", area: "embed", mount: "/embed/other" },
        ],
      },
    });
    expect(
      validateManifest(wrongSlug).some((e) =>
        e.includes("must be /embed/demo"),
      ),
    ).toBe(true);
    const notEmbed = defineModule({
      ...base,
      slug: "demo",
      routes: { web: [{ path: "", component: "C", mount: "/embed/demo" }] },
    });
    expect(
      validateManifest(notEmbed).some((e) => e.includes('use area: "embed"')),
    ).toBe(true);
  });

  it("rejects mounts inside the /a default namespace but allows bare /a", () => {
    const inside = defineModule({
      ...base,
      slug: "demo",
      routes: { web: [{ path: "", component: "C", mount: "/a/tools" }] },
    });
    expect(
      validateManifest(inside).some((e) =>
        e.includes("default-mount namespace"),
      ),
    ).toBe(true);

    const home = defineModule({
      ...base,
      slug: "dashboard",
      routes: { web: [{ path: "", component: "C", mount: "/a" }] },
    });
    expect(validateManifest(home)).toEqual([]);
  });

  it("rejects native surface on a web-only module", () => {
    const m = defineModule({
      ...base,
      slug: "demo",
      platforms: { web: true, native: false },
      nav: { native: [{ title: "Demo", href: "/a/demo" }] },
    });
    expect(
      validateManifest(m).some((e) => e.includes("platforms.native is false")),
    ).toBe(true);
  });
});

describe("validateManifestSet", () => {
  it("detects cross-module collisions", () => {
    const a = defineModule({
      ...base,
      slug: "alpha",
      database: { tables: ["mod_alpha"] },
      routes: { web: [{ path: "", component: "A", mount: "/shared" }] },
    });
    const b = defineModule({
      ...base,
      slug: "beta",
      database: { tables: ["mod_alpha"] },
      routes: { web: [{ path: "", component: "B", mount: "/shared" }] },
    });
    const errors = validateManifestSet([a, b]);
    expect(errors.some((e) => e.includes('table "mod_alpha"'))).toBe(true);
    expect(errors.some((e) => e.includes('web mount "/shared"'))).toBe(true);
  });

  it("claims a moved routes.base and the old /a/<slug> path", () => {
    const portal = defineModule({
      ...base,
      slug: "client-portal",
      routes: { base: "portal", web: [{ path: "", component: "Home" }] },
    });
    expect(routeBase(portal)).toBe("portal");
    expect(routeBase(defineModule({ ...base, slug: "alpha" }))).toBe("alpha");
    // A module whose slug is another's base collides with it…
    const other = defineModule({ ...base, slug: "portal" });
    expect(
      validateManifestSet([portal, other]).some((e) =>
        e.includes('app path "/a/portal"'),
      ),
    ).toBe(true);
    // …and so does one moving onto the old path, which now redirects.
    const onOld = defineModule({
      ...base,
      slug: "beta",
      routes: { base: "client-portal" },
    });
    expect(
      validateManifestSet([portal, onOld]).some((e) =>
        e.includes('app path "/a/client-portal"'),
      ),
    ).toBe(true);
    expect(validateManifestSet([portal])).toEqual([]);
  });

  it('claims each top-level page with routes.base ""', () => {
    const portal = defineModule({
      ...base,
      slug: "client-portal",
      routes: {
        base: "",
        moved: { staff: "inbox" },
        web: [
          { path: "tickets/[id]", component: "Ticket" },
          { path: "inbox", component: "Inbox" },
        ],
      },
    });
    expect(appSegments(portal).sort()).toEqual([
      "client-portal",
      "inbox",
      "tickets",
    ]);
    expect(validateManifest(portal)).toEqual([]);
    const tickets = defineModule({ ...base, slug: "tickets" });
    expect(
      validateManifestSet([portal, tickets]).some((e) =>
        e.includes('app path "/a/tickets"'),
      ),
    ).toBe(true);
    // Every page needs a plain first segment, and not the slug.
    const bad = defineModule({
      ...base,
      slug: "client-portal",
      routes: {
        base: "",
        web: [
          { path: "", component: "Home" },
          { path: "[id]", component: "Thing" },
          { path: "client-portal/x", component: "X" },
        ],
      },
    });
    expect(validateManifest(bad)).toHaveLength(3);
    // `moved` only means something with a base.
    expect(
      validateManifest(
        defineModule({ ...base, slug: "alpha", routes: { moved: { a: "b" } } }),
      ),
    ).toEqual(["[alpha] routes.moved needs a routes.base"]);
  });

  it("allows one admin assistant per site", () => {
    const one = (slug: string) =>
      defineModule({
        ...base,
        slug,
        admin: { components: true, assistant: { component: "Assistant" } },
      });
    expect(validateManifestSet([one("alpha")])).toEqual([]);
    expect(
      validateManifestSet([one("alpha"), one("beta")]).some((e) =>
        e.includes('admin assistant "admin.assistant"'),
      ),
    ).toBe(true);
  });

  it("requires dependencies to be installed", () => {
    const a = defineModule({
      ...base,
      slug: "reminders",
      requires: ["notifications"],
    });
    const errors = validateManifestSet([a]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('requires "notifications"');
  });

  it("points at a stale dependency when its newer table is missing", () => {
    const crm = defineModule({
      ...base,
      slug: "crm",
      version: "1.1.1",
      database: { tables: ["mod_crm_contacts"] },
    });
    const portal = defineModule({
      ...base,
      slug: "client-portal",
      requires: ["crm"],
      database: {
        dml: ["mod_crm_contacts", "mod_crm_cases"],
        triggersOn: ["mod_crm_cases"],
      },
    });
    const errors = validateManifestSet([crm, portal]);
    expect(errors).toHaveLength(2);
    for (const e of errors) {
      expect(e).toContain('"mod_crm_cases"');
      expect(e).toContain("installed crm@1.1.1");
      expect(e).toContain("pnpm mod update crm");
    }
  });

  it("passes a valid set", () => {
    const notif = defineModule({ ...base, slug: "notifications" });
    const rem = defineModule({
      ...base,
      slug: "reminders",
      requires: ["notifications"],
    });
    expect(validateManifestSet([notif, rem])).toEqual([]);
  });
});

describe("lintModuleSql", () => {
  const opts = {
    slug: "chat",
    file: "001_initial.sql",
    ownTables: ["mod_chat_threads", "mod_chat_messages"],
  };

  it("accepts SQL that only touches owned tables (auth.uid() allowed)", () => {
    const sql = `
      create table public.mod_chat_threads (
        id uuid primary key,
        user_id uuid not null
      );
      alter table public.mod_chat_threads enable row level security;
      create policy "own" on public.mod_chat_threads
        for all to authenticated using (user_id = (select auth.uid()));
      create index x on public.mod_chat_threads (user_id);
    `;
    expect(lintModuleSql(sql, opts)).toEqual([]);
  });

  it("flags DDL on undeclared tables", () => {
    const sql = `alter table public.profiles add column hacked boolean;`;
    const errors = lintModuleSql(sql, opts);
    expect(errors.some((e) => e.includes('"profiles"'))).toBe(true);
  });

  it("flags auth/storage references and role/grant DDL", () => {
    const errors = lintModuleSql(
      `
      update auth.users set email = 'x';
      grant all on public.mod_chat_threads to anon;
      create role hacker;
      insert into storage.buckets (id) values ('x');
    `,
      opts,
    );
    expect(errors.some((e) => e.includes("auth schema"))).toBe(true);
    expect(errors.some((e) => e.includes("GRANT"))).toBe(true);
    expect(errors.some((e) => e.includes("role DDL"))).toBe(true);
    expect(errors.some((e) => e.includes("storage schema"))).toBe(true);
  });

  it("allows whitelisted DML from requires and rejects the rest", () => {
    const sql = `
      insert into public.mod_notifications (user_id) values ('x');
      insert into public.tags (name) values ('y');
    `;
    const errors = lintModuleSql(sql, {
      ...opts,
      allowedDmlTables: ["mod_notifications"],
    });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"tags"');
  });

  it("treats legacy ext_ table names as the module's own mod_ tables", () => {
    const sql = `
      create table public.ext_chat_threads (id uuid primary key);
      alter table if exists public.ext_chat_threads rename to mod_chat_threads;
      insert into public.ext_notifications (user_id) values ('x');
    `;
    expect(
      lintModuleSql(sql, { ...opts, allowedDmlTables: ["mod_notifications"] }),
    ).toEqual([]);
    expect(
      lintModuleSql(`create table public.ext_billing_x (id int);`, opts),
    ).toHaveLength(1);
  });

  it("ignores commented-out SQL", () => {
    expect(lintModuleSql(`-- drop table public.profiles;`, opts)).toEqual([]);
  });

  it("does not read policy, trigger or FK 'update' clauses as DML", () => {
    const sql = `
      create policy "upd" on public.mod_chat_threads
        for update to authenticated using (true) with check (true);
      create policy "upd2" on public.mod_chat_threads for update using (true);
      create trigger mod_chat_touch before update on public.mod_chat_threads
        for each row execute function public.mod_chat_touch();
      create trigger mod_chat_x after insert or update of title on public.mod_chat_threads
        for each row execute function public.mod_chat_touch();
      create table public.mod_chat_messages (
        thread_id uuid references public.mod_chat_threads (id) on update cascade on delete cascade
      );
      insert into public.mod_chat_threads (id) values ('x')
        on conflict (id) do update set id = excluded.id;
    `;
    expect(lintModuleSql(sql, opts)).toEqual([]);
  });

  it("still catches real UPDATE statements on foreign tables", () => {
    for (const sql of [
      `update public.profiles set display_name = 'x';`,
      `update only profiles set display_name = 'x';`,
      `update profiles as p set display_name = 'x';`,
      `update "profiles" set display_name = 'x';`,
      `with x as (update profiles set display_name = 'x' returning id) select 1;`,
    ]) {
      const errors = lintModuleSql(sql, opts);
      expect(
        errors.some((e) => e.includes('"profiles"')),
        sql,
      ).toBe(true);
    }
    expect(
      lintModuleSql(`update public.mod_chat_threads t set title = 'x';`, opts),
    ).toEqual([]);
  });

  it("allows triggers only on declared hook-point tables, with a mod_ name", () => {
    const sql = `
      create trigger mod_chat_on_org after insert on public.organizations
        for each row execute function public.mod_chat_on_org();
    `;
    expect(lintModuleSql(sql, opts)).toHaveLength(1);
    expect(
      lintModuleSql(sql, { ...opts, triggerTables: ["organizations"] }),
    ).toEqual([]);
    const badName = `create or replace trigger on_org after insert on public.organizations
      for each row execute function public.mod_chat_on_org();`;
    const errors = lintModuleSql(badName, {
      ...opts,
      triggerTables: ["organizations"],
    });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("mod_chat_*");
  });
});

describe("database.triggersOn", () => {
  it("accepts core hook-points and required modules' tables", () => {
    const notif = defineModule({
      ...base,
      slug: "notifications",
      database: { tables: ["mod_notifications"] },
    });
    const crm = defineModule({
      ...base,
      slug: "crm",
      requires: ["notifications"],
      database: {
        tables: ["mod_crm_accounts"],
        triggersOn: ["organizations", "profiles", "mod_notifications"],
      },
    });
    expect(validateManifest(crm)).toEqual([]);
    expect(validateManifestSet([notif, crm])).toEqual([]);
  });

  it("rejects arbitrary core tables and tables of modules not required", () => {
    const other = defineModule({
      ...base,
      slug: "other",
      database: { tables: ["mod_other_x"] },
    });
    const crm = defineModule({
      ...base,
      slug: "crm",
      database: { triggersOn: ["subscriptions", "mod_other_x"] },
    });
    expect(validateManifest(crm)).toHaveLength(1);
    expect(validateManifestSet([other, crm])).toHaveLength(1);
  });
});

describe("admin placement", () => {
  it("accepts a module that owns one of the kit's sections", () => {
    const m = defineModule({
      ...base,
      slug: "billing",
      admin: { section: "commerce", ownsSection: true },
      cms: { hasSettings: true },
    });
    expect(validateManifest(m)).toEqual([]);
  });

  it("requires a real section and a settings page to own a section", () => {
    const noSection = defineModule({
      ...base,
      slug: "billing",
      admin: { ownsSection: true },
      cms: { hasSettings: true },
    });
    expect(validateManifest(noSection).join("\n")).toMatch(
      /ownsSection needs admin\.section/,
    );
    const noSettings = defineModule({
      ...base,
      slug: "billing",
      admin: { section: "commerce", ownsSection: true },
    });
    expect(validateManifest(noSettings).join("\n")).toMatch(
      /needs cms\.hasSettings/,
    );
  });

  it("rejects a section the kit doesn't have", () => {
    expect(() =>
      defineModule({
        ...base,
        slug: "billing",
        admin: { section: "money" as never },
      }),
    ).toThrow();
  });

  it("needs each Home tile of a module to have its own id", () => {
    const m = defineModule({
      ...base,
      slug: "billing",
      admin: {
        home: {
          stats: [
            { id: "subscriptions", label: "Active Subscriptions" },
            { id: "subscriptions", label: "Subscriptions" },
          ],
        },
      },
    });
    expect(validateManifest(m).join("\n")).toMatch(
      /admin\.home\.stats ids must be unique/,
    );
    expect(() =>
      defineModule({
        ...base,
        slug: "billing",
        admin: { home: { stats: [{ id: "Not Kebab", label: "X" }] } },
      }),
    ).toThrow();
  });
});

describe("dashboard widgets (kit 2.13)", () => {
  it("accepts sized member widgets and resolves their keys and default size", () => {
    const m = defineModule({
      ...base,
      slug: "demo",
      dashboard: {
        member: [
          {
            id: "upcoming",
            title: "Upcoming",
            web: "UpcomingWidget",
            sizes: ["1x1", "2x1"],
          },
          {
            id: "all",
            title: "All",
            web: "AllWidget",
            sizes: ["2x1", "2x2"],
            defaultSize: "2x2",
            default: false,
          },
        ],
      },
    });
    expect(validateManifest(m)).toEqual([]);
    expect(
      memberWidgets(m).map((w) => [w.key, w.defaultSize, w.default]),
    ).toEqual([
      ["demo:upcoming", "1x1", { order: 100 }],
      ["demo:all", "2x2", false],
    ]);
  });

  it("turns the deprecated widgets field into one 1x1 widget", () => {
    const m = defineModule({
      ...base,
      slug: "demo",
      widgets: { web: "DemoWidget" },
    });
    expect(memberWidgets(m)).toMatchObject([
      {
        id: "main",
        key: "demo:main",
        title: base.name,
        web: "DemoWidget",
        sizes: ["1x1"],
      },
    ]);
  });

  it("rejects bad widget declarations", () => {
    const m = defineModule({
      ...base,
      slug: "demo",
      platforms: { native: false },
      widgets: { web: "Old" },
      dashboard: {
        member: [
          { id: "a", title: "A", web: "A", sizes: ["1x1"], defaultSize: "2x2" },
          { id: "a", title: "A again", native: "A" },
          { id: "none", title: "None" },
        ],
        admin: [
          {
            id: "b",
            title: "B",
            component: "B",
            width: { default: "x-small", min: "small" },
          },
        ],
      },
    });
    const errors = validateManifest(m).join("\n");
    expect(errors).toContain(
      "sets both dashboard.member and the deprecated widgets field",
    );
    expect(errors).toContain("defaultSize 2x2 isn't one of its sizes");
    expect(errors).toContain('two widgets with id "a"');
    expect(errors).toContain(
      "has a native component but platforms.native is false",
    );
    expect(errors).toContain('"none" names no web or native component');
    expect(errors).toContain("needs admin.components");
    expect(errors).toContain("width.default x-small is outside its min/max");
  });
});

describe("connectors serving several modules (kit 2.21)", () => {
  const slack = (over: Record<string, unknown> = {}) =>
    defineModule({
      ...base,
      kitCompat: ">=2.21.0 <3",
      slug: "slack",
      kind: "connector",
      adapters: [
        { for: "projects", server: true },
        { for: "chat", server: true, web: "SlackChatChannel" },
      ],
      cms: { settingsTabFor: ["projects", "chat"] },
      ...over,
    });

  it("accepts optional targets that aren't in requires", () => {
    const m = slack();
    expect(m.kind).toBe("connector");
    expect(validateManifest(m)).toEqual([]);
  });

  it("still needs adapter.for in requires for a single-target adapter", () => {
    const m = defineModule({
      ...base,
      slug: "billing-adapter-x",
      adapter: { for: "billing", server: true },
    });
    expect(
      validateManifest(m).some((e) =>
        e.includes('adapter.for "billing" must be listed in requires'),
      ),
    ).toBe(true);
  });

  it("rejects adapter together with adapters, and an entry with nothing in it", () => {
    const errors = validateManifest(
      slack({
        adapter: { for: "chat", server: true },
        adapters: [{ for: "chat" }],
      }),
    );
    expect(errors.some((e) => e.includes("mutually exclusive"))).toBe(true);
    expect(
      errors.some((e) => e.includes("adapters[chat] declares no contribution")),
    ).toBe(true);
  });

  it("checks each entry's platform", () => {
    const errors = validateManifest(slack({ platforms: { web: false } }));
    expect(errors).toContain(
      "[slack] declares a web adapter for chat but platforms.web is false",
    );
  });

  it("needs every settings tab target in requires or adapters", () => {
    expect(
      validateManifest(slack({ cms: { settingsTabFor: ["projects", "crm"] } })),
    ).toEqual([
      '[slack] cms.settingsTabFor "crm" must be listed in requires or adapters[].for (the target\'s settings global hosts the tab)',
    ]);
    // Required targets still count.
    expect(
      validateManifest(
        slack({ requires: ["crm"], cms: { settingsTabFor: ["crm", "chat"] } }),
      ),
    ).toEqual([]);
  });

  it("rejects replacing itself or something it requires", () => {
    const errors = validateManifest(
      slack({ requires: ["chat"], replaces: ["slack", "chat"] }),
    );
    expect(errors).toContain("[slack] cannot replace itself");
    expect(
      errors.some((e) => e.includes('replaces "chat" and also requires it')),
    ).toBe(true);
  });

  it("never installs a module next to the one it replaces", () => {
    const old = defineModule({
      ...base,
      slug: "chat-adapter-slack",
      cms: { settingsTabFor: "chat" },
      requires: ["chat"],
    });
    const chat = defineModule({ ...base, slug: "chat" });
    const set = [chat, old, slack({ replaces: ["chat-adapter-slack"] })];
    expect(validateManifestSet(set)).toEqual([
      '[slack] replaces "chat-adapter-slack", which is still installed — remove it (pnpm mod add removes it when it installs slack)',
    ]);
    expect(
      validateManifestSet([chat, slack({ replaces: ["chat-adapter-slack"] })]),
    ).toEqual([]);
  });

  it("doesn't count optional targets as dependencies of the set", () => {
    expect(validateManifestSet([slack()])).toEqual([]);
  });
});
