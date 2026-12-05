import { describe, expect, it } from "vitest";

import type { AdminNavPlacement } from "@acme/mod-kit";
import { childOf, inSection } from "@acme/mod-kit";

import type { NavEntity, NavModelInput, NavModule } from "./nav-model";
import { buildNavModel, formatBadgeCount, isNavItemActive } from "./nav-model";
import { defaultPermissions } from "./role-visibility";

const collection = (
  slug: string,
  label: string,
  admin: { group: string | false; custom: AdminNavPlacement },
): NavEntity => ({
  type: "collection",
  slug,
  label,
  group: admin.group,
  placement: admin.custom,
});

const billing: NavModule = {
  slug: "billing",
  name: "Billing",
  section: "commerce",
  ownsSection: true,
  hasSettings: true,
};
const chat: NavModule = {
  slug: "chat",
  name: "AI Chat",
  section: "module",
  ownsSection: false,
  hasSettings: true,
};
const docs: NavModule = {
  slug: "docs",
  name: "Docs",
  section: "content",
  ownsSection: false,
  hasSettings: true,
};

const entities: NavEntity[] = [
  collection("users", "Users", inSection("people", 10)),
  collection("enrollments", "Enrollments", childOf("users")),
  collection("media", "Media", inSection("content", 920)),
  collection("posts", "Posts", inSection("content", 10)),
  collection("series", "Series", inSection("content", 50)),
  collection("lessons", "Lessons", childOf("series")),
  collection("reports", "Reports", inSection("community", 60)),
  collection("kit-modules", "Modules", inSection("system", 10)),
  {
    type: "global",
    slug: "site-settings",
    label: "Site Settings",
    ...(({ group, custom }) => ({ group, placement: custom }))(
      inSection("settings", 10),
    ),
  },
  collection("mod-billing-plans", "Plans", {
    ...inSection("commerce", 10),
    custom: { ...inSection("commerce", 10).custom, modSlug: "billing" },
  }),
  collection("mod-billing-subscriptions", "Subscriptions", {
    ...inSection("commerce", 30),
    custom: { ...inSection("commerce", 30).custom, modSlug: "billing" },
  }),
  collection("mod-chat-skills", "Skills", {
    group: "AI Chat",
    custom: { navModule: "chat", modSlug: "chat" },
  }),
  collection("mod-docs-pages", "Docs", {
    ...inSection("content", 80),
    custom: { ...inSection("content", 80).custom, modSlug: "docs" },
  }),
];

const input = (over: Partial<NavModelInput> = {}): NavModelInput => ({
  entities,
  modules: [billing, chat, docs],
  links: [
    {
      id: "nav-updates",
      label: "Updates",
      path: "/updates",
      section: "system",
      order: 20,
    },
  ],
  disabledModules: [],
  badges: [],
  isAdmin: true,
  ...over,
});

const shape = (model: ReturnType<typeof buildNavModel>) =>
  model.map((g) => `${g.label}: ${g.items.map((i) => i.label).join(", ")}`);

describe("buildNavModel by role (PLAN §25)", () => {
  const groupsFor = (role: "admin" | "editor" | "author") =>
    buildNavModel(
      input({
        permissions: defaultPermissions(role),
        isAdmin: role === "admin",
      }),
    ).map((g) => g.label);

  it("gives admins every section", () => {
    expect(groupsFor("admin")).toEqual(
      expect.arrayContaining(["People", "Commerce", "Settings", "System"]),
    );
  });

  it("keeps editors to the work they do", () => {
    const groups = groupsFor("editor");
    expect(groups).toEqual(
      expect.arrayContaining(["Content", "Community", "AI Chat"]),
    );
    for (const hidden of ["People", "Commerce", "Settings", "System"]) {
      expect(groups).not.toContain(hidden);
    }
  });

  it("shows authors Content only", () => {
    expect(groupsFor("author")).toEqual(["Content"]);
  });
});

describe("buildNavModel", () => {
  it("orders sections, then module groups, then Settings and System", () => {
    expect(shape(buildNavModel(input()))).toEqual([
      "Content: Posts, Series, Docs, Media",
      "Community: Reports",
      "People: Users",
      "Commerce: Plans, Subscriptions, Billing Settings",
      "AI Chat: Overview, Skills, Settings",
      "Settings: Site Settings",
      "System: Modules, Updates",
    ]);
    expect(buildNavModel(input()).map((g) => g.zone)).toEqual([
      "main",
      "main",
      "main",
      "main",
      "modules",
      "settings",
      "settings",
    ]);
  });

  it("gives children no link, and keeps the parent active on their pages", () => {
    const model = buildNavModel(input());
    const labels = model.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).not.toContain("Lessons");
    expect(labels).not.toContain("Enrollments");

    const series = model
      .flatMap((g) => g.items)
      .find((i) => i.id === "nav-series");
    expect(series?.match).toEqual([
      "/collections/series",
      "/collections/lessons",
    ]);
    if (!series) throw new Error("Series link missing");
    expect(isNavItemActive(series, "/collections/lessons/12")).toBe(true);
    expect(isNavItemActive(series, "/collections/series")).toBe(true);
    // A longer slug that merely starts the same isn't a match.
    expect(isNavItemActive(series, "/collections/series-archive")).toBe(false);
  });

  it("drops a disabled module's links, its settings link and its group", () => {
    const model = buildNavModel(
      input({ disabledModules: ["billing", "chat"] }),
    );
    expect(shape(model)).toEqual([
      "Content: Posts, Series, Docs, Media",
      "Community: Reports",
      "People: Users",
      "Settings: Site Settings",
      "System: Modules, Updates",
    ]);
  });

  it("shows module settings links to admins only", () => {
    const labels = buildNavModel(input({ isAdmin: false }))
      .flatMap((g) => g.items)
      .map((i) => i.label);
    expect(labels).not.toContain("Billing Settings");
    expect(labels).not.toContain("Settings");
  });

  it("links settings from a section only for the module that owns it", () => {
    // Docs sits in Content but doesn't own it: no "Docs Settings" link.
    const content = buildNavModel(input()).find((g) => g.key === "content");
    expect(content?.items.map((i) => i.label)).not.toContain("Docs Settings");
  });

  it("makes no group for a module that only has settings", () => {
    const model = buildNavModel(
      input({
        entities: entities.filter((e) => e.slug !== "mod-chat-skills"),
      }),
    );
    expect(model.map((g) => g.label)).not.toContain("AI Chat");
  });

  it("omits a section with nothing in it", () => {
    const model = buildNavModel(input());
    for (const absent of [
      "Sales",
      "Support",
      "Operations",
      "Marketing",
      "Insights",
      "Channels",
    ]) {
      expect(model.map((g) => g.label)).not.toContain(absent);
    }
  });

  it("puts count pills on links and sums them on the group, most urgent tone first", () => {
    const model = buildNavModel(
      input({
        entities: [
          ...entities,
          collection(
            "payload-jobs",
            "Background Jobs",
            inSection("system", 30),
          ),
        ],
        badges: [
          { path: "/collections/reports", count: 4, tone: "error" },
          {
            path: "/collections/mod-billing-subscriptions",
            count: 2,
            tone: "warning",
          },
          { path: "/updates", count: 2 },
          { path: "/collections/payload-jobs", count: 1, tone: "error" },
          { path: "/collections/posts", count: 0, tone: "error" },
        ],
      }),
    );
    const group = (key: string) => model.find((g) => g.key === key);
    expect(group("community")?.badge).toEqual({ count: 4, tone: "error" });
    expect(group("commerce")?.badge).toEqual({ count: 2, tone: "warning" });
    // Updates 2 (default) + Background Jobs 1 (error) = 3, error.
    expect(group("system")?.badge).toEqual({ count: 3, tone: "error" });
    // A count of zero shows nothing.
    expect(group("content")?.badge).toBeUndefined();
    expect(
      group("commerce")?.items.find((i) => i.label === "Subscriptions")?.badge,
    ).toEqual({ count: 2, tone: "warning" });
  });

  it("keeps a group the kit doesn't know, after the kit's sections", () => {
    const model = buildNavModel(
      input({
        entities: [
          ...entities,
          collection("widgets", "Widgets", {
            group: "Plugin Things",
            custom: {},
          }),
        ],
      }),
    );
    const labels = model.map((g) => g.label);
    expect(labels).toContain("Plugin Things");
    expect(labels.indexOf("Plugin Things")).toBeGreaterThan(
      labels.indexOf("Commerce"),
    );
    expect(labels.indexOf("Plugin Things")).toBeLessThan(
      labels.indexOf("AI Chat"),
    );
  });

  it("places an entity that only has a section label as its group", () => {
    const model = buildNavModel(
      input({
        entities: [
          collection("forms", "Forms", { group: "Marketing", custom: {} }),
        ],
        modules: [],
        links: [],
      }),
    );
    expect(shape(model)).toEqual(["Marketing: Forms"]);
  });
});

describe("formatBadgeCount", () => {
  it("caps at 99+", () => {
    expect(formatBadgeCount(7)).toBe("7");
    expect(formatBadgeCount(99)).toBe("99");
    expect(formatBadgeCount(100)).toBe("99+");
  });

  it("keeps a link active on the custom views that belong to it", () => {
    const groups = buildNavModel(
      input({ extraPaths: { posts: ["/posts-calendar"] } }),
    );
    const posts = groups
      .flatMap((g) => g.items)
      .find((i) => i.id === "nav-posts");
    if (!posts) throw new Error("Posts link missing");
    expect(isNavItemActive(posts, "/posts-calendar")).toBe(true);
    expect(isNavItemActive(posts, "/updates")).toBe(false);
  });

  it("starts a module's own group with its page, and gives it that page", () => {
    const groups = buildNavModel(input());
    const chatGroup = groups.find((g) => g.key === "module:chat");
    expect(chatGroup?.items.map((i) => i.label)).toEqual([
      "Overview",
      "Skills",
      "Settings",
    ]);
    const overview = chatGroup?.items[0];
    const modulesLink = groups
      .flatMap((g) => g.items)
      .find((i) => i.id === "nav-kit-modules");
    if (!overview || !modulesLink) throw new Error("links missing");
    // AI Chat's page lights AI Chat › Overview, not System › Modules too.
    const withModulePages = {
      ...modulesLink,
      match: [...modulesLink.match, "/modules"],
    };
    withModulePages.except = modulesLink.except;
    expect(isNavItemActive(overview, "/modules/chat")).toBe(true);
    expect(isNavItemActive(withModulePages, "/modules/chat")).toBe(false);
    // A module with no group of its own is still under System › Modules.
    expect(isNavItemActive(withModulePages, "/modules/billing")).toBe(true);
  });

  it("lists pinned module groups first, in pin order", () => {
    const crm: NavModule = {
      slug: "crm",
      name: "CRM",
      section: "module",
      ownsSection: false,
      hasSettings: false,
    };
    const withCrm = input({
      modules: [billing, chat, docs, crm],
      entities: [
        ...entities,
        collection("mod-crm-accounts", "Accounts", {
          group: "CRM",
          custom: { navModule: "crm", modSlug: "crm" },
        }),
      ],
    });
    const moduleGroups = (pinned?: string[]) =>
      buildNavModel({ ...withCrm, pinned })
        .filter((g) => g.zone === "modules")
        .map((g) => [g.label, g.pinned ?? false]);
    // By name without pins.
    expect(moduleGroups()).toEqual([
      ["AI Chat", false],
      ["CRM", false],
    ]);
    expect(moduleGroups(["crm"])).toEqual([
      ["CRM", true],
      ["AI Chat", false],
    ]);
    // A pin for a module that has no group here is ignored.
    expect(moduleGroups(["billing", "gone", "chat"])).toEqual([
      ["AI Chat", true],
      ["CRM", false],
    ]);
  });
});
