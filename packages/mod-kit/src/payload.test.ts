import { readFileSync } from "node:fs";
import type { CollectionConfig, Payload } from "payload";
import { describe, expect, it, vi } from "vitest";

import { childOf, inSection } from "./admin-sections";
import {
  adapterGroupName,
  composeCollectionTabs,
  composeSettingsTabs,
  coreCollectionTabs,
  defineAdapterCollectionTab,
  defineAdapterSettings,
  defineModuleSettings,
  getAdapterSettings,
  getModuleSettings,
  moduleCollectionTabs,
  placeModuleCollections,
  ROW_LABEL_COMPONENT,
  settingsGroupName,
  updateModuleSettings,
} from "./payload";

describe("adapterGroupName", () => {
  it("turns a slug into a valid group field name", () => {
    expect(adapterGroupName("chat-adapter-slack")).toBe(
      "adapter_chat_adapter_slack",
    );
  });
});

describe("defineAdapterSettings", () => {
  const adapter = defineAdapterSettings({
    slug: "chat-adapter-slack",
    name: "Slack",
    target: "chat",
    description: "Answer in Slack.",
    fields: [{ name: "enabled", type: "checkbox", defaultValue: true }],
  });

  it("namespaces fields under a per-adapter group and collects inner defaults", () => {
    expect(adapter.target).toBe("chat");
    expect(adapter.groupName).toBe("adapter_chat_adapter_slack");
    expect(adapter.defaults).toEqual({ enabled: true });
    expect(adapter.tab.label).toBe("Slack");
    // One wrapping group named for the adapter holds the author fields.
    const group = adapter.tab.fields[0] as {
      name: string;
      type: string;
      fields: { name: string }[];
    };
    expect(group).toMatchObject({
      name: "adapter_chat_adapter_slack",
      type: "group",
    });
    expect(group.fields[0]?.name).toBe("enabled");
  });
});

describe("composeSettingsTabs", () => {
  const base = defineModuleSettings({
    slug: "chat",
    name: "AI Chat",
    fields: [
      {
        type: "tabs",
        tabs: [{ label: "General", fields: [] }],
      },
    ],
  });
  const slack = defineAdapterSettings({
    slug: "chat-adapter-slack",
    name: "Slack",
    target: "chat",
    fields: [{ name: "enabled", type: "checkbox", defaultValue: true }],
  });

  it("appends each adapter tab to the base tabs field and nests its defaults", () => {
    const composed = composeSettingsTabs(base, [slack]);
    const tabsField = composed.global.fields[0] as {
      tabs: { label: string }[];
    };
    expect(tabsField.tabs.map((t) => t.label)).toEqual(["General", "Slack"]);
    expect(composed.defaults).toMatchObject({
      adapter_chat_adapter_slack: { enabled: true },
    });
  });

  it("returns the base unchanged when there are no adapters", () => {
    expect(composeSettingsTabs(base, [])).toBe(base);
  });

  it("does not mutate the base settings", () => {
    composeSettingsTabs(base, [slack]);
    const baseTabs = base.global.fields[0] as { tabs: unknown[] };
    expect(baseTabs.tabs).toHaveLength(1);
    expect(base.defaults).not.toHaveProperty("adapter_chat_adapter_slack");
  });
});

describe("module settings on the kit-modules row", () => {
  const chat = defineModuleSettings({
    slug: "chat",
    name: "AI Chat",
    fields: [
      { name: "maxHistory", type: "number", defaultValue: 20 },
      { name: "model", type: "text", defaultValue: "a" },
    ],
  });
  const slack = defineAdapterSettings({
    slug: "chat-adapter-slack",
    name: "Slack",
    target: "chat",
    fields: [{ name: "enabled", type: "checkbox", defaultValue: true }],
  });

  function fakePayload(rows: Record<string, unknown>[]) {
    const updates: { id: unknown; data: Record<string, unknown> }[] = [];
    const payload = {
      find: ({ where }: { where: { slug: { equals: string } } }) =>
        Promise.resolve({
          docs: rows.filter((r) => r.slug === where.slug.equals),
        }),
      update: (args: { id: unknown; data: Record<string, unknown> }) => {
        updates.push(args);
        return Promise.resolve({});
      },
    } as unknown as Payload;
    return { payload, updates };
  }

  it("names the group after the slug and hides the legacy global", () => {
    expect(settingsGroupName("chat-adapter-slack")).toBe(
      "mod_chat_adapter_slack",
    );
    expect(chat.groupName).toBe("mod_chat");
    expect(chat.global.admin?.hidden).toBe(true);
  });

  it("reads the row's group over the defaults, ignoring nulls", async () => {
    const { payload } = fakePayload([
      { slug: "chat", mod_chat: { maxHistory: 5, model: null } },
    ]);
    expect(await getModuleSettings(payload, chat)).toEqual({
      maxHistory: 5,
      model: "a",
    });
  });

  it("falls back to the defaults before the row exists", async () => {
    const { payload } = fakePayload([]);
    expect(await getModuleSettings(payload, chat)).toEqual({
      maxHistory: 20,
      model: "a",
    });
  });

  it("reads an adapter's tab inside its target's group", async () => {
    const { payload } = fakePayload([
      {
        slug: "chat",
        mod_chat: { adapter_chat_adapter_slack: { enabled: false } },
      },
    ]);
    expect(await getAdapterSettings(payload, slack)).toEqual({
      enabled: false,
    });
  });

  it("writes settings into the module's group", async () => {
    const { payload, updates } = fakePayload([{ id: 7, slug: "chat" }]);
    await updateModuleSettings(payload, chat, { maxHistory: 9 });
    expect(updates).toEqual([
      expect.objectContaining({ id: 7, data: { mod_chat: { maxHistory: 9 } } }),
    ]);
  });
});

describe("ROW_LABEL_COMPONENT", () => {
  it("is pinned in the host's import map", () => {
    const importMap = readFileSync(
      new URL(
        "../../../apps/nextjs/src/app/(payload)/admin/importMap.js",
        import.meta.url,
      ),
      "utf8",
    );
    expect(importMap).toContain(`"${ROW_LABEL_COMPONENT}"`);
  });
});

describe("placeModuleCollections", () => {
  const plans: CollectionConfig = { slug: "mod-billing-plans", fields: [] };

  it("puts an unplaced collection in the module's section", () => {
    const [placed] = placeModuleCollections(
      { slug: "billing", name: "Billing", section: "commerce" },
      [plans],
    );
    expect(placed?.admin?.group).toBe("Commerce");
    expect(placed?.admin?.custom).toMatchObject({
      navSection: "commerce",
      modSlug: "billing",
    });
  });

  it("gives a module without a section its own group", () => {
    const [placed] = placeModuleCollections(
      { slug: "chat", name: "AI Chat", section: "module" },
      [{ slug: "mod-chat-skills", fields: [], admin: { custom: { a: 1 } } }],
    );
    expect(placed?.admin?.group).toBe("AI Chat");
    expect(placed?.admin?.custom).toEqual({
      a: 1,
      navModule: "chat",
      modSlug: "chat",
    });
  });

  it("keeps a collection that placed itself, and a child's hidden link", () => {
    const [own, child] = placeModuleCollections(
      { slug: "docs", name: "Docs", section: "module" },
      [
        { slug: "mod-docs-pages", fields: [], admin: inSection("content", 80) },
        {
          slug: "mod-docs-notes",
          fields: [],
          admin: childOf("mod-docs-pages"),
        },
      ],
    );
    expect(own?.admin?.group).toBe("Content");
    expect(own?.admin?.custom).toMatchObject({
      navSection: "content",
      navOrder: 80,
      modSlug: "docs",
    });
    expect(child?.admin?.group).toBe(false);
    expect(child?.admin?.custom).toMatchObject({
      navParent: "mod-docs-pages",
    });
  });

  it("hides a disabled module's collections, and keeps the collection's own rule", () => {
    let disabled = false;
    const [placed, staffOnly] = placeModuleCollections(
      { slug: "billing", name: "Billing", section: "commerce" },
      [
        plans,
        {
          slug: "mod-billing-coupons",
          fields: [],
          admin: { hidden: ({ user }) => !user },
        },
      ],
      () => disabled,
    );
    const hidden = (c: CollectionConfig | undefined, user: unknown) => {
      const rule = c?.admin?.hidden;
      return typeof rule === "function" ? rule({ user } as never) : rule;
    };
    expect(hidden(placed, {})).toBe(false);
    expect(hidden(staffOnly, null)).toBe(true);
    expect(hidden(staffOnly, {})).toBe(false);
    disabled = true;
    expect(hidden(placed, {})).toBe(true);
    expect(hidden(staffOnly, {})).toBe(true);
  });

  it("leaves `hidden: true` alone and adds no rule without a disabled check", () => {
    const [always] = placeModuleCollections(
      { slug: "billing", name: "Billing", section: "commerce" },
      [{ slug: "mod-billing-x", fields: [], admin: { hidden: true } }],
      () => false,
    );
    expect(always?.admin?.hidden).toBe(true);
    const [plain] = placeModuleCollections(
      { slug: "billing", name: "Billing", section: "commerce" },
      [plans],
    );
    expect(plain?.admin?.hidden).toBeUndefined();
  });

  it("rejects a hand-written group", () => {
    expect(() =>
      placeModuleCollections(
        { slug: "billing", name: "Billing", section: "commerce" },
        [{ slug: "mod-billing-x", fields: [], admin: { group: "Money" } }],
      ),
    ).toThrow(/admin\.group/);
  });

  // Kit 2.10.x only (2.11 throws for these too): modules built for 2.9 set
  // their group by hand, and 2.10.0 took the site down at boot.
  it("places a hand-set section or module-name group, with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const [section, own] = placeModuleCollections(
      { slug: "feedback", name: "Feedback", section: "module" },
      [
        {
          slug: "mod-feedback-changelog",
          fields: [],
          admin: { group: "Marketing", custom: { navOrder: 30 } },
        },
        {
          slug: "mod-feedback-boards",
          fields: [],
          admin: { group: "Feedback" },
        },
      ],
    );
    expect(section?.admin?.group).toBe("Marketing");
    expect(section?.admin?.custom).toMatchObject({
      navSection: "marketing",
      navOrder: 30,
      modSlug: "feedback",
    });
    expect(own?.admin?.group).toBe("Feedback");
    expect(own?.admin?.custom).toMatchObject({
      navModule: "feedback",
      modSlug: "feedback",
    });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0]?.[0]).toMatch(/inSection\("marketing"\)/);
    warn.mockRestore();
  });
});

describe("collection tabs on the kit's own collections", () => {
  const stripeTab = defineAdapterCollectionTab({
    slug: "billing-adapter-stripe",
    target: "billing",
    collection: "mod-billing-plans",
    label: "Stripe",
    fields: [{ name: "stripePriceId", type: "text" }],
  });
  const usersTab = defineAdapterCollectionTab({
    slug: "billing",
    target: "core",
    collection: "users",
    label: "Subscriptions",
    fields: [
      {
        name: "subscriptions",
        type: "join",
        collection: "mod-billing-subscriptions",
        on: "user",
      },
    ],
  });
  const users: CollectionConfig = {
    slug: "users",
    fields: [
      { name: "email", type: "email" },
      { type: "tabs", tabs: [{ label: "Profile", fields: [] }] },
    ],
  };

  it("splits tabs by who owns the target collection", () => {
    expect(coreCollectionTabs([stripeTab, usersTab])).toEqual([usersTab]);
    expect(moduleCollectionTabs([stripeTab, usersTab])).toEqual([stripeTab]);
  });

  it("adds a module's tab after the kit collection's own tabs", () => {
    const [composed] = composeCollectionTabs([users], [usersTab]);
    const tabs = composed?.fields.find((f) => f.type === "tabs");
    expect(tabs?.type === "tabs" && tabs.tabs.map((t) => t.label)).toEqual([
      "Profile",
      "Subscriptions",
    ]);
    // The kit's own definition isn't touched.
    expect(users.fields[1]).toMatchObject({ tabs: [{ label: "Profile" }] });
  });

  it("hides a module's tab while the module is turned off", () => {
    let off = false;
    const [composed] = composeCollectionTabs(
      [users],
      [usersTab],
      (slug) => off && slug === "billing",
    );
    const tabs = composed?.fields.find((f) => f.type === "tabs");
    const tab = tabs?.type === "tabs" ? tabs.tabs[1] : undefined;
    const condition = tab?.admin?.condition as (() => boolean) | undefined;
    expect(condition?.()).toBe(true);
    off = true;
    expect(condition?.()).toBe(false);
  });

  it("fails loudly when the kit collection isn't there or has no tabs", () => {
    expect(() => composeCollectionTabs([], [usersTab])).toThrow(
      /targets "users", which isn't installed/,
    );
    expect(() =>
      composeCollectionTabs([{ slug: "users", fields: [] }], [usersTab]),
    ).toThrow(/no top-level "tabs" field/);
  });
});
