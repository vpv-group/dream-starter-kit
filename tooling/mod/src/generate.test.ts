import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { defineModule } from "@acme/mod-kit";

import type { LoadedModule } from "./manifests";
import {
  applyEnvExampleBlock,
  buildAllGeneratedFiles,
  buildEnvExampleBlock,
  buildExpoNativeJson,
  buildExpoPluginsJson,
  buildExpoRegistry,
  buildNextAdminRegistry,
  buildNextAdminServerRegistry,
  buildNextClientRegistry,
  buildNextDataRegistry,
  buildNextPayloadRegistry,
  buildNextServerRegistry,
  buildStubs,
  buildTranspileJson,
  gatedDefaultExport,
  noFramePaths,
  unresolvedNativeNav,
} from "./generate";
import { bumpVersion, dependencyOrder, nextVersion } from "./migrations";

function loaded(
  manifest: Parameters<typeof defineModule>[0],
  envClientKeys: string[] = [],
): LoadedModule {
  const m = defineModule(manifest);
  return {
    manifest: m,
    dir: `/repo/modules/${m.slug}`,
    packageName: `@acme/mod-${m.slug}`,
    envClientKeys,
    envServerKeys: [],
    payloadMigrations: [],
    nativePackages: {},
  };
}

const chat = loaded({
  slug: "chat",
  name: "AI Chat",
  version: "1.0.0",
  kitCompat: ">=2.0.0 <3",
  nav: {
    web: [
      { title: "Chat", href: "/a/chat", icon: "IconMessageCircle", order: 20 },
    ],
  },
  routes: {
    web: [
      { path: "", component: "ChatHome" },
      { path: "[threadId]", component: "ChatThread" },
    ],
    native: [{ path: "", component: "ChatHome" }],
  },
  widgets: { web: "ChatWidget" },
  server: { routes: true },
  database: { tables: ["mod_chat_threads"] },
});

const billing = loaded({
  slug: "billing",
  name: "Billing",
  version: "1.0.0",
  kitCompat: ">=2.0.0 <3",
  routes: {
    web: [
      { path: "", component: "BillingPage", mount: "/billing" },
      { path: "", component: "PricingPage", area: "public", mount: "/pricing" },
    ],
  },
});

describe("generated registries", () => {
  it("emits an inert empty state", () => {
    const data = buildNextDataRegistry([]);
    expect(data).toContain("export const modInstalled: ModInstalled[] = []");
    const client = buildNextClientRegistry([]);
    expect(client).toContain('export * from "./registry.data.generated";');
    expect(client).not.toContain("@tabler/icons-react");
    const server = buildNextServerRegistry([]);
    expect(server).toContain('import "server-only"');
    expect(server).toContain("= {}");
  });

  it("puts embed routes in the bare (embed) group under /embed/<slug>", () => {
    const embed = loaded({
      slug: "widgety",
      name: "Widgety",
      version: "1.0.0",
      kitCompat: ">=2.0.0 <3",
      routes: {
        web: [
          { path: "", component: "EmbedHome", area: "embed" },
          { path: "p/[post]", component: "EmbedPost", area: "embed" },
        ],
      },
    });
    const paths = buildStubs([embed]).map((f) => f.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "apps/nextjs/src/app/(frontend)/(embed)/embed/widgety/page.tsx",
        "apps/nextjs/src/app/(frontend)/(embed)/embed/widgety/p/[post]/page.tsx",
        "apps/nextjs/src/app/(frontend)/(embed)/embed/widgety/layout.tsx",
      ]),
    );
  });

  it("lists the URL of every web page marked noFrame, wherever it mounts", () => {
    const portal = loaded({
      slug: "portal",
      name: "Portal",
      version: "1.0.0",
      kitCompat: ">=2.0.0 <3",
      routes: {
        web: [
          { path: "", component: "Home" },
          { path: "consent", component: "Consent", noFrame: true },
          { path: "accept/[token]", component: "Accept", noFrame: true },
          {
            path: "",
            component: "Join",
            area: "public",
            mount: "/join",
            noFrame: true,
          },
        ],
        native: [{ path: "consent", component: "Consent", noFrame: true }],
      },
    });
    const flat = loaded({
      slug: "desk",
      name: "Desk",
      version: "1.0.0",
      kitCompat: ">=2.0.0 <3",
      routes: {
        base: "",
        web: [
          { path: "tickets", component: "Tickets" },
          { path: "tickets/[id]/approve", component: "Approve", noFrame: true },
        ],
      },
    });
    expect(noFramePaths([chat, portal, flat])).toEqual([
      "/a/portal/accept/[token]",
      "/a/portal/consent",
      "/a/tickets/[id]/approve",
      "/join",
    ]);
    expect(buildNextDataRegistry([portal])).toContain(
      'export const modNoFramePaths: string[] = ["/a/portal/accept/[token]","/a/portal/consent","/join"];',
    );
    expect(buildNextDataRegistry([chat])).toContain(
      "export const modNoFramePaths: string[] = [];",
    );
  });

  it("refuses noFrame on an embed page", () => {
    expect(() =>
      defineModule({
        slug: "widgety",
        name: "Widgety",
        version: "1.0.0",
        kitCompat: ">=2.0.0 <3",
        routes: {
          web: [
            { path: "", component: "EmbedHome", area: "embed", noFrame: true },
          ],
        },
      }),
    ).toThrow(/noFrame/);
  });

  it("emits modMcp only for modules declaring server.mcp", () => {
    const withMcp = loaded({
      slug: "notes-x",
      name: "Notes X",
      version: "1.0.0",
      kitCompat: ">=2.0.0 <3",
      server: { routes: true, mcp: true },
    });
    const out = buildNextServerRegistry([chat, withMcp]);
    expect(out).toContain(
      'import { routes as routes_notes_x, mcp as mcp_notes_x } from "@acme/mod-notes-x/server";',
    );
    expect(out).toMatch(
      /modMcp: Record<string, ModMcpExtension> = \{\n {2}"notes-x": mcp_notes_x,\n\}/,
    );
  });

  it("bakes nav defaults, widgets and icons as literals", () => {
    const out = buildNextClientRegistry([chat]);
    expect(out).toContain(
      'import { IconMessageCircle } from "@tabler/icons-react";',
    );
    expect(out).toContain(
      'import { ChatWidget as widget_chat_main } from "@acme/mod-chat/web";',
    );
    // A module on the deprecated `widgets` field gets one 1x1 widget, "main".
    expect(out).toContain(
      '{ slug: "chat", id: "main", key: "chat:main", title: "AI Chat", sizes: ["1x1"], defaultSize: "1x1", audience: "everyone", defaultOrder: 100, Widget: widget_chat_main },',
    );
    const data = buildNextDataRegistry([chat]);
    expect(data).toContain('key: "chat:main"');
    // Same key the boot reconcile gives the nav-items row.
    expect(data).toContain('key: "mod:chat:/a/chat"');
    expect(data).toContain('icon: "IconMessageCircle"');
  });

  it("maps native module screens by href for the tab bar", () => {
    const out = buildExpoRegistry([chat]);
    expect(out).toContain(
      'import { ChatHome as screen_chat_0 } from "@acme/mod-chat/native";',
    );
    expect(out).toContain('"/a/chat": screen_chat_0,');
  });

  it("keeps the data registry free of imports (safe for server code and CLIs)", () => {
    const data = buildNextDataRegistry([chat, billing]);
    expect(data).not.toMatch(/^import /m);
    expect(data).toContain("export function hasModule");
  });

  it("is deterministic", () => {
    const a = buildAllGeneratedFiles([chat, billing]);
    const b = buildAllGeneratedFiles([chat, billing]);
    expect(a).toEqual(b);
  });

  it("lists module packages for transpilePackages", () => {
    expect(JSON.parse(buildTranspileJson([chat, billing]))).toEqual([
      "@acme/mod-chat",
      "@acme/mod-billing",
    ]);
  });
});

/** Runs the `movedTarget` a generated redirect stub inlines. */
function movedTargetOf(stub: string): (path: string) => string {
  const start = stub.indexOf("const MOVED");
  const end = stub.indexOf("\n}\n", stub.indexOf("function movedTarget")) + 2;
  // The inlined code is TypeScript; strip its two annotations to run it.
  const js = stub
    .slice(start, end)
    .replace(": [string, string][]", "")
    .replace("(path: string): string", "(path)");
  return runInNewContext(`${js}; movedTarget`) as (path: string) => string;
}

describe("buildStubs", () => {
  it("re-exports metadata and generateMetadata from rsc route stubs", () => {
    const guide = loaded({
      slug: "guide",
      name: "Guide",
      version: "1.0.0",
      kitCompat: ">=2.0.0 <3",
      routes: {
        web: [
          {
            path: "",
            component: "GuideIndex",
            area: "public",
            mount: "/guide",
            rsc: true,
            metadata: "metadata",
          },
          {
            path: "[slug]",
            component: "GuideDetail",
            area: "public",
            mount: "/guide",
            rsc: true,
            generateMetadata: "generateMetadata",
          },
        ],
      },
    });
    const stubs = buildStubs([guide]);
    const index = stubs.find((f) => f.path.endsWith("/guide/page.tsx"));
    const detail = stubs.find((f) => f.path.endsWith("/guide/[slug]/page.tsx"));
    expect(index?.content).toContain(
      'export { metadata as metadata } from "@acme/mod-guide/web-server";',
    );
    expect(index?.content).not.toContain("generateMetadata");
    expect(detail?.content).toContain(
      'export { generateMetadata as generateMetadata } from "@acme/mod-guide/web-server";',
    );
  });

  it("generates default-mount stubs with an enabled-gating layout", () => {
    const paths = buildStubs([chat]).map((f) => f.path);
    expect(paths).toContain(
      "apps/nextjs/src/app/(frontend)/(app)/a/chat/page.tsx",
    );
    expect(paths).toContain(
      "apps/nextjs/src/app/(frontend)/(app)/a/chat/[threadId]/page.tsx",
    );
    expect(paths).toContain(
      "apps/nextjs/src/app/(frontend)/(app)/a/chat/layout.tsx",
    );
    expect(paths).toContain("apps/expo/src/app/(app)/a/chat/index.tsx");
  });

  it("mounts at routes.base and redirects the old /a/<slug> paths", () => {
    const portal = loaded({
      slug: "client-portal",
      name: "Client portal",
      version: "1.0.0",
      kitCompat: ">=2.12.0 <3",
      routes: {
        base: "portal",
        web: [
          { path: "", component: "Home" },
          { path: "tickets/[id]", component: "Ticket" },
        ],
        native: [{ path: "", component: "HomeScreen" }],
      },
    });
    const files = buildStubs([portal]);
    const paths = files.map((f) => f.path);
    const app = "apps/nextjs/src/app/(frontend)/(app)";
    expect(paths).toEqual(
      expect.arrayContaining([
        `${app}/a/portal/page.tsx`,
        `${app}/a/portal/tickets/[id]/page.tsx`,
        `${app}/a/portal/layout.tsx`,
        `${app}/a/client-portal/[[...rest]]/page.tsx`,
        "apps/expo/src/app/(app)/a/portal/index.tsx",
        "apps/expo/src/app/(app)/a/client-portal/index.tsx",
        "apps/expo/src/app/(app)/a/client-portal/[...rest].tsx",
      ]),
    );
    expect(paths).not.toContain(`${app}/a/client-portal/page.tsx`);
    expect(paths).not.toContain(`${app}/a/client-portal/layout.tsx`);
    const moved = files.find((f) => f.path.includes("[[...rest]]"));
    const target = movedTargetOf(moved?.content ?? "");
    expect(target("")).toBe("portal");
    expect(target("tickets/42")).toBe("portal/tickets/42");
    // Every stub is the module's, so the next sync removes it.
    expect(files.every((f) => f.slug === "client-portal")).toBe(true);
    // No base: nothing moves.
    expect(buildStubs([chat]).some((f) => f.path.includes("...rest"))).toBe(
      false,
    );
  });

  it('mounts each page at /a/<path> with routes.base ""', () => {
    const portal = loaded({
      slug: "client-portal",
      name: "Client portal",
      version: "1.0.0",
      kitCompat: ">=2.12.0 <3",
      routes: {
        base: "",
        moved: {
          "": "portal",
          staff: "inbox",
          "staff/quotes": "portal/quotes",
        },
        web: [
          { path: "portal", component: "Home" },
          { path: "tickets", component: "Tickets" },
          { path: "tickets/[id]", component: "Ticket" },
          { path: "inbox/[threadId]", component: "Thread" },
          { path: "portal/quotes/[id]", component: "StaffQuote" },
        ],
        native: [
          { path: "portal/index", component: "HomeScreen" },
          { path: "tickets/[id]", component: "TicketScreen" },
        ],
      },
    });
    const files = buildStubs([portal]);
    const paths = files.map((f) => f.path);
    const app = "apps/nextjs/src/app/(frontend)/(app)";
    const expo = "apps/expo/src/app/(app)";
    expect(paths).toEqual(
      expect.arrayContaining([
        `${app}/a/portal/page.tsx`,
        `${app}/a/portal/quotes/[id]/page.tsx`,
        `${app}/a/tickets/page.tsx`,
        `${app}/a/tickets/[id]/page.tsx`,
        `${app}/a/inbox/[threadId]/page.tsx`,
        `${app}/a/client-portal/[[...rest]]/page.tsx`,
        `${expo}/a/portal/index.tsx`,
        `${expo}/a/tickets/[id].tsx`,
        `${expo}/a/client-portal/[...rest].tsx`,
      ]),
    );
    // One enabled/access gate per top-level page, none over the whole of /a.
    expect(paths.filter((p) => p.endsWith("layout.tsx")).sort()).toEqual([
      `${app}/a/inbox/layout.tsx`,
      `${app}/a/portal/layout.tsx`,
      `${app}/a/tickets/layout.tsx`,
    ]);
    const moved = files.find((f) => f.path.includes("[[...rest]]"));
    const target = movedTargetOf(moved?.content ?? "");
    expect(target("")).toBe("portal");
    expect(target("tickets/42")).toBe("tickets/42");
    expect(target("staff")).toBe("inbox");
    expect(target("staff/7")).toBe("inbox/7");
    // The longest match wins.
    expect(target("staff/quotes/9")).toBe("portal/quotes/9");
    // Whole segments only.
    expect(target("staffing")).toBe("staffing");
  });

  it("generates mount-override stubs in the right layout groups", () => {
    const files = buildStubs([billing]);
    const paths = files.map((f) => f.path);
    expect(paths).toContain(
      "apps/nextjs/src/app/(frontend)/(app)/billing/page.tsx",
    );
    expect(paths).toContain(
      "apps/nextjs/src/app/(frontend)/(public)/pricing/page.tsx",
    );
    const stub = files.find((f) => f.path.endsWith("(app)/billing/page.tsx"));
    expect(stub?.content).toContain(
      'export { BillingPage as default } from "@acme/mod-billing/web";',
    );
    expect(stub?.slug).toBe("billing");
  });

  it("generates nested dynamic stubs for multi-segment paths", () => {
    const crm = loaded({
      slug: "crm",
      name: "CRM",
      version: "1.0.0",
      kitCompat: ">=2.0.0 <3",
      routes: {
        web: [
          { path: "", component: "CrmHome" },
          { path: "[object]", component: "ObjectList" },
          { path: "[object]/[id]", component: "RecordPage" },
          { path: "settings", component: "CrmSettings" },
        ],
        native: [
          { path: "", component: "CrmHomeScreen" },
          { path: "[object]/index", component: "ObjectListScreen" },
          { path: "[object]/[id]", component: "RecordScreen" },
        ],
      },
    });
    const files = buildStubs([crm]);
    const paths = files.map((f) => f.path);
    const web = "apps/nextjs/src/app/(frontend)/(app)/a/crm";
    expect(paths).toEqual(
      expect.arrayContaining([
        `${web}/page.tsx`,
        `${web}/[object]/page.tsx`,
        `${web}/[object]/[id]/page.tsx`,
        `${web}/settings/page.tsx`,
        "apps/expo/src/app/(app)/a/crm/index.tsx",
        "apps/expo/src/app/(app)/a/crm/[object]/index.tsx",
        "apps/expo/src/app/(app)/a/crm/[object]/[id].tsx",
      ]),
    );
    // One enabled-gating layout for the whole mount, not one per segment.
    expect(paths.filter((p) => p.endsWith("/layout.tsx"))).toEqual([
      `${web}/layout.tsx`,
    ]);
    expect(
      files.find((f) => f.path === `${web}/[object]/[id]/page.tsx`)?.content,
    ).toContain('export { RecordPage as default } from "@acme/mod-crm/web";');
  });
});

describe("env example fence", () => {
  it("replaces the fenced block idempotently", () => {
    const mod = loaded(
      {
        slug: "chat",
        name: "AI Chat",
        version: "1.0.0",
        kitCompat: ">=1",
        env: { hasServer: false, hasClient: true },
      },
      ["MOD_CHAT_FLAG"],
    );
    const block = buildEnvExampleBlock([mod]);
    const once = applyEnvExampleBlock("# base env\n", block);
    expect(once).toContain("# NEXT_PUBLIC_MOD_CHAT_FLAG=");
    expect(once).toContain("# EXPO_PUBLIC_MOD_CHAT_FLAG=");
    const twice = applyEnvExampleBlock(once, block);
    expect(twice).toBe(once);
  });
});

describe("migration version assignment", () => {
  it("bumps 14-digit versions as real timestamps", () => {
    expect(bumpVersion("20261231235959")).toBe("20270101000000");
  });

  it("assigns strictly increasing unused versions", () => {
    const taken = new Set(["20260609000001", "20270101000000"]);
    const now = new Date(Date.UTC(2026, 5, 11, 12, 0, 0));
    const v1 = nextVersion(taken, now);
    expect(v1).toBe("20270101000001");
    taken.add(v1);
    expect(nextVersion(taken, now)).toBe("20270101000002");
  });

  it("uses the current time when it is already past every taken version", () => {
    const taken = new Set(["20260609000001"]);
    const now = new Date(Date.UTC(2026, 5, 11, 12, 0, 0));
    expect(nextVersion(taken, now)).toBe("20260611120000");
  });
});

describe("gated native stubs", () => {
  it("wrap like Prettier when the line is too long", () => {
    expect(gatedDefaultExport('"mod_crm_access_ok"', "CrmScreen")).toBe(
      'export default withModuleAccess("mod_crm_access_ok", CrmScreen);',
    );
    expect(
      gatedDefaultExport('"mod_client_portal_access_ok"', "PortalTicketScreen"),
    ).toBe(
      'export default withModuleAccess(\n  "mod_client_portal_access_ok",\n  PortalTicketScreen,\n);',
    );
  });
});

describe("migration pin order", () => {
  const mod = (slug: string, requires: string[] = []) => ({
    manifest: { slug, requires },
  });

  it("puts a module after the modules it requires", () => {
    const order = dependencyOrder([
      mod("client-portal", ["crm", "notifications"]),
      mod("crm", ["notifications"]),
      mod("chat"),
      mod("notifications"),
    ]).map((m) => m.manifest.slug);
    expect(order.indexOf("notifications")).toBeLessThan(order.indexOf("crm"));
    expect(order.indexOf("crm")).toBeLessThan(order.indexOf("client-portal"));
    expect(order).toHaveLength(4);
  });

  it("keeps the input order when there are no dependencies, and survives cycles", () => {
    expect(
      dependencyOrder([mod("b"), mod("a"), mod("c")]).map(
        (m) => m.manifest.slug,
      ),
    ).toEqual(["b", "a", "c"]);
    expect(
      dependencyOrder([mod("x", ["y"]), mod("y", ["x"])]).map(
        (m) => m.manifest.slug,
      ),
    ).toHaveLength(2);
  });
});

describe("module access + admin settings", () => {
  const crm = loaded({
    slug: "crm",
    name: "CRM",
    version: "1.1.0",
    kitCompat: ">=2.0.0 <3",
    nav: {
      web: [{ title: "CRM", href: "/a/crm", order: 20, audience: "staff" }],
      native: [{ title: "CRM", href: "/a/crm", order: 20 }],
    },
    routes: {
      web: [{ path: "", component: "CrmPage" }],
      native: [{ path: "", component: "CrmScreen" }],
    },
    access: { check: "mod_crm_access_ok" },
    database: { tables: ["mod_crm_contacts"] },
    admin: { settingsComponent: true },
  });

  it("gates the web layout with the access check", () => {
    const layout = buildStubs([crm]).find((f) =>
      f.path.endsWith("/a/crm/layout.tsx"),
    );
    expect(layout?.content).toContain(
      'if (!(await hasModuleAccess("mod_crm_access_ok"))) redirect("/a");',
    );
    expect(layout?.content).toContain(
      'import { notFound, redirect } from "next/navigation";',
    );
    // Ungated modules keep the plain enabled-only layout.
    const plain = buildStubs([chat]).find((f) =>
      f.path.endsWith("/a/chat/layout.tsx"),
    );
    expect(plain?.content).not.toContain("hasModuleAccess");
  });

  it("skips the access redirect on a public-only mount", () => {
    const notes = loaded({
      slug: "notes",
      name: "Notes",
      version: "1.0.0",
      kitCompat: ">=2.16.0 <3",
      access: { check: "mod_notes_access_ok" },
      routes: {
        web: [
          { path: "", component: "NotesLibraryPage" },
          {
            path: "share/[token]",
            component: "NoteSharePage",
            area: "public",
            mount: "/notes",
          },
        ],
      },
    });
    const stubs = buildStubs([notes]);
    const appLayout = stubs.find((f) => f.path.endsWith("/a/notes/layout.tsx"));
    const publicLayout = stubs.find((f) =>
      f.path.endsWith("/(public)/notes/layout.tsx"),
    );
    expect(appLayout?.content).toContain(
      'if (!(await hasModuleAccess("mod_notes_access_ok"))) redirect("/a");',
    );
    expect(publicLayout?.content).toContain("isModuleEnabled");
    expect(publicLayout?.content).not.toContain("hasModuleAccess");
    expect(publicLayout?.content).not.toContain("redirect");
  });

  it("skips the access redirect on embed pages", () => {
    const notes = loaded({
      slug: "notes",
      name: "Notes",
      version: "1.0.0",
      kitCompat: ">=2.16.0 <3",
      access: { check: "mod_notes_access_ok" },
      routes: {
        web: [
          { path: "", component: "NotesLibraryPage" },
          { path: "share/[token]", component: "NoteEmbedPage", area: "embed" },
        ],
      },
    });
    const stubs = buildStubs([notes]);
    const appLayout = stubs.find((f) => f.path.endsWith("/a/notes/layout.tsx"));
    const embedLayout = stubs.find((f) =>
      f.path.endsWith("/(embed)/embed/notes/layout.tsx"),
    );
    expect(appLayout?.content).toContain(
      'if (!(await hasModuleAccess("mod_notes_access_ok"))) redirect("/a");',
    );
    expect(embedLayout?.content).toContain("isModuleEnabled");
    expect(embedLayout?.content).not.toContain("hasModuleAccess");
    expect(embedLayout?.content).not.toContain("redirect");
  });

  it("wraps native screens in the access gate", () => {
    const screen = buildStubs([crm]).find(
      (f) => f.path === "apps/expo/src/app/(app)/a/crm/index.tsx",
    );
    expect(screen?.content).toContain(
      'export default withModuleAccess("mod_crm_access_ok", CrmScreen);',
    );
  });

  it("bakes the access check and staff-only nav defaults into the registries", () => {
    const data = buildNextDataRegistry([crm]);
    expect(data).toContain('accessCheck: "mod_crm_access_ok"');
    expect(data).toContain('audience: "staff"');
    // Owned tables, for Uninstall's row counts.
    expect(data).toContain('tables: ["mod_crm_contacts"]');
    const expo = buildExpoRegistry([crm]);
    expect(expo).toContain('accessCheck: "mod_crm_access_ok"');
    // Gated screens stay gated when rendered inside a tab slot.
    expect(expo).toContain('import { withModuleAccess } from "./access-gate";');
    expect(expo).toContain(
      '"/a/crm": withModuleAccess("mod_crm_access_ok", screen_crm_0),',
    );
  });

  it("flattens web submenu children into rows that point at their parent", () => {
    const grouped = loaded({
      slug: "crm",
      name: "CRM",
      version: "1.3.0",
      kitCompat: ">=2.5.0 <3",
      nav: {
        web: [
          {
            title: "CRM",
            href: "/a/crm",
            icon: "IconBriefcase",
            order: 20,
            children: [
              { title: "Leads", href: "/a/crm/leads", icon: "IconUserPlus" },
              { title: "Cases", href: "/a/crm/cases", audience: "members" },
              {
                title: "Partners",
                href: "/a/crm/partner",
                audience: "staff",
                check: "mod_crm_can_manage_partners",
              },
            ],
          },
        ],
        native: [{ title: "CRM", href: "/a/crm", order: 20 }],
      },
      routes: { web: [{ path: "", component: "CrmPage" }] },
    });
    const data = buildNextDataRegistry([grouped]);
    expect(data).toContain(
      '{ key: "mod:crm:/a/crm/leads", module: "crm", title: "Leads", href: "/a/crm/leads", icon: "IconUserPlus", order: 20.01, parent: "mod:crm:/a/crm" },',
    );
    expect(data).toContain(
      '{ key: "mod:crm:/a/crm/cases", module: "crm", title: "Cases", href: "/a/crm/cases", order: 20.02, audience: "members", parent: "mod:crm:/a/crm" },',
    );
    // A child's own check travels with its row.
    expect(data).toContain(
      '{ key: "mod:crm:/a/crm/partner", module: "crm", title: "Partners", href: "/a/crm/partner", order: 20.03, audience: "staff", parent: "mod:crm:/a/crm", check: "mod_crm_can_manage_partners" },',
    );
    // Native stays flat, and child icons reach the web icon map.
    expect(buildExpoRegistry([grouped])).not.toContain("/a/crm/leads");
    expect(buildNextClientRegistry([grouped])).toContain("IconUserPlus");
  });

  it("keys native screens by the URL Expo serves, without a trailing /index", () => {
    const portal = loaded({
      slug: "client-portal",
      name: "Client portal",
      version: "0.4.0",
      kitCompat: ">=2.12.0 <3",
      nav: { native: [{ title: "Support", href: "/a/portal", order: 15 }] },
      routes: {
        base: "",
        native: [
          { path: "portal/index", component: "PortalScreen" },
          { path: "tickets/[id]", component: "TicketScreen" },
        ],
      },
    });
    const expo = buildExpoRegistry([portal]);
    expect(expo).toContain('"/a/portal": screen_client_portal_0,');
    expect(expo).not.toContain("/a/portal/index");
    expect(unresolvedNativeNav([portal])).toEqual([]);
    const broken = loaded({
      slug: "broken",
      name: "Broken",
      version: "1.0.0",
      kitCompat: ">=2.0.0 <3",
      nav: { native: [{ title: "Gone", href: "/a/gone", order: 1 }] },
      routes: { native: [{ path: "", component: "BrokenScreen" }] },
    });
    expect(unresolvedNativeNav([broken])).toEqual([
      { slug: "broken", href: "/a/gone" },
    ]);
  });

  it("lists ./admin settings components for the module page", () => {
    expect(buildNextPayloadRegistry([crm])).toContain('{ slug: "crm" },');
    const admin = buildNextAdminRegistry([crm]);
    expect(admin.startsWith('"use client";')).toBe(true);
    expect(admin).toContain(
      'import { AdminSettings as admin_crm } from "@acme/mod-crm/admin";',
    );
    expect(admin).toContain("crm: admin_crm,");
    expect(buildNextAdminRegistry([chat])).toContain(
      "modAdminComponents: Record<string, ComponentType> = {};",
    );
  });

  it("lists a module's named admin components (admin.components)", () => {
    const parts = loaded({
      slug: "shop",
      name: "Shop",
      version: "1.0.0",
      kitCompat: ">=2.9.0 <3",
      admin: { components: true },
    });
    const admin = buildNextAdminRegistry([parts, crm]);
    expect(admin).toContain(
      'import { adminComponents as parts_shop } from "@acme/mod-shop/admin";',
    );
    expect(admin).toContain("shop: parts_shop,");
    // Settings and parts stay in their own maps.
    expect(admin).not.toContain("shop: admin_shop");
    expect(admin).not.toContain("crm: parts_crm");
  });
});

describe("adapters, services and slots", () => {
  const core = loaded({
    slug: "billing",
    name: "Billing",
    version: "2.0.0",
    kitCompat: ">=2.0.0 <3",
    server: { routes: true, services: true },
    slots: { web: { "premium-content": "PremiumContent" } },
    cms: { collections: ["mod-billing-plans"], hasSettings: true },
  });
  const stripe = loaded({
    slug: "billing-adapter-stripe",
    name: "Stripe",
    version: "1.0.0",
    kitCompat: ">=2.0.0 <3",
    requires: ["billing"],
    adapter: { for: "billing", server: true, web: "webProvider" },
    admin: { settingsComponent: true },
    server: { publicRoutes: true },
    cms: { settingsTabFor: "billing", hasCollectionTabs: true },
  });

  it("emits services and lazy adapter loaders in the server registry", () => {
    const server = buildNextServerRegistry([core, stripe]);
    expect(server).toContain(
      'import { routes as routes_billing, services as services_billing } from "@acme/mod-billing/server";',
    );
    expect(server).toContain('"billing": services_billing,');
    expect(server).toContain(
      '{ slug: "billing-adapter-stripe", load: () => import("@acme/mod-billing-adapter-stripe/server") },',
    );
    expect(server).toContain("registerModAdapters({");
    // Services are registered for other modules (getModServices).
    expect(server).toContain("registerModServices(modServices);");
    // No adapters → no loader call.
    const plain = buildNextServerRegistry([chat]);
    expect(plain).not.toContain("registerModAdapters");
    expect(plain).toContain("registerModServices(modServices);");
  });

  it("composes adapter settings + collection tabs and registers loaders in the payload registry", () => {
    const payload = buildNextPayloadRegistry([core, stripe]);
    expect(payload).toContain(
      "import { composeCollectionTabs, composeSettingsTabs, coreCollectionTabs, moduleCollectionTabs, placeModuleCollections } from",
    );
    expect(payload).toContain(
      "...payload_billing_adapter_stripe.collectionTabs,",
    );
    // Tabs on other modules' collections merge here; tabs on the kit's own
    // are handed to payload.config.ts.
    expect(payload).toContain(
      "moduleCollectionTabs(collectionTabs), isModuleDisabledCached)",
    );
    expect(payload).toContain(
      "modCoreCollectionTabs: AdapterCollectionTab[] = coreCollectionTabs(collectionTabs);",
    );
    expect(buildNextPayloadRegistry([chat])).toContain(
      "modCoreCollectionTabs: AdapterCollectionTab[] = [];",
    );
    expect(payload).toContain(
      "const billingSettings = composeSettingsTabs(payload_billing.settings, [",
    );
    expect(payload).toContain("registerModAdapters({");
    // An adapter is a connector of the module it plugs into.
    expect(payload).toContain(
      '{ slug: "billing-adapter-stripe", name: "Stripe", kind: "connector", section: "module", ownsSection: false, hasSettings: false, connectorFor: ["billing"] },',
    );
    // The adapter's panel renders on billing's page.
    expect(payload).toContain(
      '{ slug: "billing-adapter-stripe", page: "billing" },',
    );
  });

  it("serves the installed targets of a multi-target connector and skips absent ones", () => {
    // Serves billing (installed) and crm (not installed).
    const pay = loaded({
      slug: "pay",
      name: "Pay",
      version: "1.0.0",
      kitCompat: ">=2.21.0 <3",
      kind: "connector",
      adapters: [
        {
          for: "billing",
          server: true,
          web: "BillingProvider",
          native: "NativeBilling",
        },
        { for: "crm", server: true, web: "CrmPanel", native: "NativeCrm" },
      ],
      admin: { settingsComponent: true },
      cms: { settingsTabFor: ["billing", "crm"], hasCollectionTabs: true },
    });
    const mods = [core, pay];

    const server = buildNextServerRegistry(mods);
    expect(server).toContain(
      'import { type ModMcpExtension, type ModPublicRouteTable, type ModRouteTable, type ModServices, pickModAdapter, registerModAdapters, registerModServices } from "@acme/mod-kit/server";',
    );
    expect(server).toContain(
      '{ slug: "pay", load: () => import("@acme/mod-pay/server").then((m) => pickModAdapter(m, "billing")) },',
    );
    expect(server).not.toContain('"crm"');
    expect(server).not.toMatch(/\bcrm: \[/);

    const payload = buildNextPayloadRegistry(mods);
    expect(payload).toContain(
      'import { pickModAdapter, registerModAdapters } from "@acme/mod-kit/server";',
    );
    expect(payload).toContain(
      'const billingSettings = composeSettingsTabs(payload_billing.settings, [\n  ...payload_pay.settingsTabs.filter((t) => t.target === "billing"),\n]);',
    );
    expect(payload).not.toContain("crmSettings");
    expect(payload).not.toContain("payload_crm");
    expect(payload).toContain(
      '...payload_pay.collectionTabs.filter((t) => ["core", "billing"].includes(t.target)),',
    );
    expect(payload).toContain(
      '{ slug: "pay", name: "Pay", kind: "connector", section: "module", ownsSection: false, hasSettings: false, connectorFor: ["billing"] },',
    );
    expect(payload).toContain('{ slug: "pay", page: "billing" },');
    expect(payload).not.toContain('page: "crm"');

    const client = buildNextClientRegistry(mods);
    expect(client).toContain(
      'import { BillingProvider as adapter_pay_billing } from "@acme/mod-pay/web";',
    );
    expect(client).toContain(
      '{ slug: "pay", target: "billing", adapter: adapter_pay_billing },',
    );
    expect(client).not.toContain("CrmPanel");
    const expo = buildExpoRegistry(mods);
    expect(expo).toContain(
      '{ slug: "pay", target: "billing", adapter: adapter_pay_billing },',
    );
    expect(expo).not.toContain("NativeCrm");

    expect(buildNextDataRegistry(mods)).toContain(
      '{ slug: "pay", name: "Pay", version: "1.0.0", system: false, kind: "connector" },',
    );

    // With no target installed it's still a connector, its panel on its own page.
    const alone = buildNextPayloadRegistry([pay]);
    expect(alone).toContain("connectorFor: [] },");
    expect(alone).toContain('kind: "connector"');
    expect(alone).toContain('{ slug: "pay" },');
    expect(alone).not.toContain("registerModAdapters");
  });

  it("places each module's collections in the admin sidebar", () => {
    const commerce = loaded({
      slug: "billing",
      name: "Billing",
      version: "2.0.0",
      kitCompat: ">=2.0.0 <3",
      admin: { section: "commerce", ownsSection: true, navBadges: true },
      cms: { collections: ["mod-billing-plans"], hasSettings: true },
    });
    const payload = buildNextPayloadRegistry([commerce, chat]);
    expect(payload).toContain(
      '...placeModuleCollections({ slug: "billing", name: "Billing", section: "commerce" }, payload_billing.collections, isModuleDisabledCached),',
    );
    expect(payload).toContain(
      'import { isModuleDisabledCached } from "../lib/mod/disabled-cache";',
    );
    // Every module is listed for the sidebar, with or without collections.
    expect(payload).toContain(
      '{ slug: "billing", name: "Billing", kind: "module", section: "commerce", ownsSection: true, hasSettings: true, connectorFor: [] },',
    );
    expect(payload).toContain('{ slug: "chat", ');

    // Count pills come from the modules that declare them.
    const server = buildNextAdminServerRegistry([commerce, chat]);
    expect(server).toContain('import "server-only";');
    expect(server).toContain(
      'import { navBadges as navBadges_billing } from "@acme/mod-billing/admin-server";',
    );
    expect(server).toContain("billing: navBadges_billing,");
    expect(buildNextAdminServerRegistry([chat])).toContain(
      "modNavBadges: Record<string, NavBadgeProvider> = {};",
    );
  });

  it("lists the connections a module declares, and their checks", () => {
    const texts = loaded({
      slug: "texts",
      name: "Texts",
      version: "1.0.0",
      kitCompat: ">=2.0.0 <3",
      admin: {
        connections: [
          {
            id: "api-key",
            name: "Texts API",
            uses: "SMS",
            envVars: ["TEXTS_KEY"],
          },
          { id: "account", name: "Texts", uses: "SMS", check: true },
        ],
      },
    });
    const server = buildNextAdminServerRegistry([texts, chat]);
    expect(server).toContain(
      'import { connections as connections_texts } from "@acme/mod-texts/admin-server";',
    );
    expect(server).toContain(
      "modConnectionChecks: Record<string, ModuleConnectionChecks> = {\n  texts: connections_texts,",
    );
    expect(server).toContain(
      '{"module":"texts","id":"api-key","name":"Texts API","category":"integrations","required":false,"uses":"SMS","envVars":["TEXTS_KEY"],"check":false},',
    );
    // Removing the module removes its cards.
    const without = buildNextAdminServerRegistry([chat]);
    expect(without).toContain(
      "modDeclaredConnections: (ModuleConnectionDecl & { module: string })[] = [];",
    );
    expect(without).toContain(
      "modConnectionChecks: Record<string, ModuleConnectionChecks> = {};",
    );
  });

  it("lists what a module adds to Home and the alerts", () => {
    const billing = loaded({
      slug: "billing",
      name: "Billing",
      version: "2.0.0",
      kitCompat: ">=2.0.0 <3",
      admin: {
        attention: true,
        setupSteps: true,
        listStats: true,
        home: {
          stats: [
            { id: "subscriptions", label: "Active Subscriptions" },
            { id: "drafts", label: "Draft Plans", audience: "staff" },
            { id: "coupons", label: "Coupons", home: false },
          ],
          card: true,
        },
      },
    });
    const server = buildNextAdminServerRegistry([billing, chat]);
    expect(server).toContain(
      'import { attention as attention_billing, setupSteps as setupSteps_billing, listStats as listStats_billing, homeStats as homeStats_billing, homeCard as homeCard_billing } from "@acme/mod-billing/admin-server";',
    );
    for (const row of [
      "modAttention: Record<string, AttentionProvider> = {\n  billing: attention_billing,",
      "modSetupSteps: Record<string, SetupStepProvider> = {\n  billing: setupSteps_billing,",
      "modHomeStats: Record<string, HomeStatsProvider> = {\n  billing: homeStats_billing,",
      "modListStats: Record<string, ListStatsProvider> = {\n  billing: listStats_billing,",
      "modConnections: Record<string, ConnectionProvider> = {};",
      "modHomeCards: Record<string, HomeCardProvider> = {\n  billing: homeCard_billing,",
      // A flag that's off imports nothing.
      "modNavBadges: Record<string, NavBadgeProvider> = {};",
    ]) {
      expect(server).toContain(row);
    }

    // The kit draws the widgets; the payload registry only lists them.
    const payload = buildNextPayloadRegistry([billing, chat]);
    expect(payload).toContain(
      '{ slug: "billing-subscriptions", module: "billing", kind: "stat", id: "subscriptions", label: "Active Subscriptions", audience: "admin" },',
    );
    expect(payload).toContain(
      '{ slug: "billing-drafts", module: "billing", kind: "stat", id: "drafts", label: "Draft Plans", audience: "staff" },',
    );
    // A page-only tile says so; the default Home leaves it out.
    expect(payload).toContain(
      '{ slug: "billing-coupons", module: "billing", kind: "stat", id: "coupons", label: "Coupons", audience: "admin", home: false },',
    );
    expect(payload).toContain(
      '{ slug: "module-billing", module: "billing", kind: "card", id: "card", label: "Billing", audience: "admin" },',
    );
    expect(buildNextPayloadRegistry([chat])).toContain(
      "modHomeWidgets: ModHomeWidget[] = [];",
    );
  });

  it("names the module that draws the admin assistant", () => {
    const helper = loaded({
      slug: "helper",
      name: "Helper",
      version: "1.0.0",
      kitCompat: ">=2.10.0 <3",
      admin: {
        components: true,
        assistant: { component: "Assistant", composer: "Composer" },
      },
    });
    expect(buildNextPayloadRegistry([helper, chat])).toContain(
      'modAdminAssistant: ModAdminAssistant | null = { module: "helper", component: "Assistant", composer: "Composer", label: "Assistant" };',
    );
    expect(buildNextPayloadRegistry([chat])).toContain(
      "modAdminAssistant: ModAdminAssistant | null = null;",
    );
  });

  it("emits client adapters and slots in the client registry", () => {
    const client = buildNextClientRegistry([core, stripe]);
    expect(client).toContain(
      'import { webProvider as adapter_billing_adapter_stripe } from "@acme/mod-billing-adapter-stripe/web";',
    );
    expect(client).toContain(
      '{ slug: "billing-adapter-stripe", target: "billing", adapter: adapter_billing_adapter_stripe },',
    );
    expect(client).toContain(
      'import { PremiumContent as slot_billing_premium_content } from "@acme/mod-billing/web";',
    );
    expect(client).toContain('name: "premium-content"');
    expect(buildNextClientRegistry([chat])).toContain(
      "modClientAdapters: { slug: string; target: string; adapter: unknown }[] = [];",
    );
    expect(buildNextClientRegistry([chat])).toContain(
      "modSlots: { slug: string; name: string; Component: React.ComponentType<Record<string, unknown>> }[] = [];",
    );
  });
});

describe("native packages and config plugins", () => {
  const withNative = {
    ...loaded({
      slug: "projects",
      name: "Projects",
      version: "0.1.0",
      kitCompat: ">=2.6.0 <3",
      native: { plugin: true },
    }),
    nativePackages: { "expo-image-picker": "~58.0.4" },
  };

  it("lists modules that ship a config plugin", () => {
    expect(JSON.parse(buildExpoPluginsJson([chat, withNative]))).toEqual([
      "@acme/mod-projects",
    ]);
  });

  it("records what each module adds to the native build", () => {
    expect(JSON.parse(buildExpoNativeJson([chat, withNative]))).toEqual({
      projects: { plugin: true, packages: { "expo-image-picker": "~58.0.4" } },
    });
    expect(buildExpoNativeJson([chat])).toBe("{}\n");
  });

  it("is part of the generated set", () => {
    const paths = buildAllGeneratedFiles([withNative]).map((f) => f.path);
    expect(paths).toContain("apps/expo/src/mod/plugins.generated.json");
    expect(paths).toContain("apps/expo/src/mod/native.generated.json");
  });
});

describe("native slots", () => {
  it("emits modNativeSlots from ./native, with dotted slot names", () => {
    const projects = loaded({
      slug: "projects",
      name: "Projects",
      version: "0.2.0",
      kitCompat: ">=2.11.0 <3",
      platforms: { web: true, native: true },
      routes: { native: [{ path: "/", component: "ProjectsScreen" }] },
      slots: {
        web: { "client-portal.projects": "PortalProjects" },
        native: { "client-portal.projects": "PortalProjectsNative" },
      },
    });
    const expo = buildExpoRegistry([projects]);
    expect(expo).toContain(
      'import { PortalProjectsNative as slot_projects_client_portal_projects } from "@acme/mod-projects/native";',
    );
    expect(expo).toContain('name: "client-portal.projects"');
    expect(buildExpoRegistry([chat])).toContain(
      "modNativeSlots: { slug: string; name: string; Component: React.ComponentType<Record<string, unknown>> }[] = [];",
    );
    expect(buildNextClientRegistry([projects])).toContain(
      'import { PortalProjects as slot_projects_client_portal_projects } from "@acme/mod-projects/web";',
    );
  });
});

describe("access.nav", () => {
  it("drives the menu's accessCheck; pages keep access.check", () => {
    const m = loaded({
      slug: "projects",
      name: "Projects",
      version: "0.2.0",
      kitCompat: ">=2.11.0 <3",
      access: { check: "mod_projects_access_ok", nav: "mod_projects_nav_ok" },
      routes: { web: [{ path: "", component: "ProjectsPage" }] },
    });
    expect(buildNextDataRegistry([m])).toContain(
      'accessCheck: "mod_projects_nav_ok"',
    );
    const stub = JSON.stringify(buildStubs([m]));
    expect(stub).toContain("mod_projects_access_ok");
    expect(stub).not.toContain("mod_projects_nav_ok");
  });
});
