import type { CollectionConfig } from "payload";
import { describe, expect, it } from "vitest";

import { defineModule } from "./manifest";
import {
  composeCollectionTabs,
  composeSettingsTabs,
  defineAdapterCollectionTab,
  defineAdapterSettings,
  defineModuleSettings,
  staffFieldAccess,
} from "./payload";
import {
  getConnectorBroker,
  getHostServices,
  getModAdapters,
  getModServices,
  pickModAdapter,
  registerConnectorBroker,
  registerHostServices,
  registerModAdapters,
  registerModServices,
  setModAdaptersForTest,
  setModServicesForTest,
} from "./server";
import { validateManifest, validateManifestSet } from "./validate";

const base = {
  version: "1.0.0",
  kitCompat: ">=2.0.0 <3",
};

describe("adapter manifests", () => {
  const billing = defineModule({ ...base, slug: "billing", name: "Billing" });

  it("requires the adapter target in requires", () => {
    const m = defineModule({
      ...base,
      slug: "billing-adapter-stripe",
      name: "Stripe",
      adapter: { for: "billing", server: true },
    });
    expect(validateManifest(m).join("\n")).toMatch(
      /adapter.for "billing" must be listed in requires/,
    );
  });

  it("rejects an adapter that contributes nothing", () => {
    const m = defineModule({
      ...base,
      slug: "billing-adapter-x",
      name: "X",
      requires: ["billing"],
      adapter: { for: "billing" },
    });
    expect(validateManifest(m).join("\n")).toMatch(/declares no contribution/);
  });

  it("accepts a well-formed adapter", () => {
    const m = defineModule({
      ...base,
      slug: "billing-adapter-stripe",
      name: "Stripe",
      requires: ["billing"],
      adapter: { for: "billing", server: true, web: "webProvider" },
      cms: { settingsTabFor: "billing", hasCollectionTabs: true },
    });
    expect(validateManifest(m)).toEqual([]);
    expect(validateManifestSet([billing, m])).toEqual([]);
  });

  it("allows collection tabs without settingsTabFor (tabs on the kit's own collections)", () => {
    const m = defineModule({
      ...base,
      slug: "billing",
      name: "Billing",
      cms: { hasCollectionTabs: true },
    });
    expect(validateManifest(m)).toEqual([]);
  });
});

describe("web slots", () => {
  it("flags a web slot claimed by two modules", () => {
    const a = defineModule({
      ...base,
      slug: "aaa",
      name: "A",
      slots: { web: { "premium-content": "Gate" } },
    });
    const b = defineModule({
      ...base,
      slug: "bbb",
      name: "B",
      slots: { web: { "premium-content": "Gate" } },
    });
    expect(validateManifestSet([a, b]).join("\n")).toMatch(
      /web slot "premium-content" claimed by both "aaa" and "bbb"/,
    );
  });
});

describe("app shell slots", () => {
  it("accepts app.header and app.banner, one module each", () => {
    const a = defineModule({
      ...base,
      slug: "aaa",
      name: "A",
      slots: { web: { "app.header": "Switcher", "app.banner": "Banner" } },
    });
    const b = defineModule({
      ...base,
      slug: "bbb",
      name: "B",
      slots: { web: { "app.header": "Switcher" } },
    });
    expect(validateManifest(a)).toEqual([]);
    expect(validateManifestSet([a])).toEqual([]);
    expect(validateManifestSet([a, b]).join("\n")).toMatch(
      /web slot "app.header" claimed by both "aaa" and "bbb"/,
    );
  });
});

describe("native slots", () => {
  it("flags a native slot claimed by two modules, and needs platforms.native", () => {
    const a = defineModule({
      ...base,
      slug: "aaa",
      name: "A",
      platforms: { web: true, native: true },
      slots: { native: { "client-portal.projects": "A" } },
    });
    const b = defineModule({
      ...base,
      slug: "bbb",
      name: "B",
      platforms: { web: true, native: true },
      slots: { native: { "client-portal.projects": "B" } },
    });
    expect(validateManifestSet([a, b]).join("\n")).toMatch(
      /native slot "client-portal.projects" claimed by both "aaa" and "bbb"/,
    );
    const webOnly = defineModule({
      ...base,
      slug: "ccc",
      name: "C",
      platforms: { web: true, native: false },
      slots: { native: { "x.y": "C" } },
    });
    expect(validateManifest(webOnly).join("\n")).toMatch(
      /declares native slots but platforms.native is false/,
    );
  });
});

describe("private adapter settings tabs", () => {
  it("locks an adapter group to staff unless it opts into public read", () => {
    const priv = defineAdapterSettings({
      slug: "billing-adapter-stripe",
      name: "Stripe",
      target: "billing",
      fields: [{ name: "enabled", type: "checkbox", defaultValue: true }],
    });
    const group = priv.tab.fields[0] as { access?: { read?: unknown } };
    expect(group.access?.read).toBe(staffFieldAccess);

    const pub = defineAdapterSettings({
      slug: "x",
      name: "X",
      target: "billing",
      publicRead: true,
      fields: [],
    });
    expect((pub.tab.fields[0] as { access?: unknown }).access).toBeUndefined();
  });

  it("stores under a short key when given one", () => {
    const tab = defineAdapterSettings({
      slug: "billing-adapter-stripe",
      key: "stripe",
      name: "Stripe",
      target: "billing",
      fields: [],
    });
    expect(tab.groupName).toBe("adapter_stripe");
    expect((tab.tab.fields[0] as { name: string }).name).toBe("adapter_stripe");
  });

  it("throws instead of silently dropping tabs when the base has none", () => {
    const flat = defineModuleSettings({
      slug: "billing",
      name: "Billing",
      fields: [{ name: "heading", type: "text" }],
    });
    const tab = defineAdapterSettings({
      slug: "billing-adapter-stripe",
      name: "Stripe",
      target: "billing",
      fields: [],
    });
    expect(() => composeSettingsTabs(flat, [tab])).toThrow(
      /no top-level "tabs"/,
    );
  });
});

describe("composeCollectionTabs", () => {
  const plans: CollectionConfig = {
    slug: "mod-billing-plans",
    fields: [
      { name: "name", type: "text" },
      { type: "tabs", tabs: [{ label: "Pricing", fields: [] }] },
    ],
  };
  const stripeTab = defineAdapterCollectionTab({
    slug: "billing-adapter-stripe",
    target: "billing",
    collection: "mod-billing-plans",
    label: "Stripe",
    fields: [{ name: "stripePriceId", type: "text" }],
  });

  it("appends an unnamed tab to the target collection only", () => {
    const other: CollectionConfig = { slug: "other", fields: [] };
    const [composed, untouched] = composeCollectionTabs(
      [plans, other],
      [stripeTab],
    );
    const tabs = (composed?.fields[1] as { tabs: { label: string }[] }).tabs;
    expect(tabs.map((t) => t.label)).toEqual(["Pricing", "Stripe"]);
    // Unnamed → no `name`, so the fields stay at the document root.
    expect("name" in (tabs[1] as object)).toBe(false);
    expect(untouched).toBe(other);
    // The input is not mutated.
    expect((plans.fields[1] as { tabs: unknown[] }).tabs).toHaveLength(1);
  });

  it("throws for a missing tabs field or an uninstalled collection", () => {
    const flat: CollectionConfig = { slug: "mod-billing-plans", fields: [] };
    expect(() => composeCollectionTabs([flat], [stripeTab])).toThrow(
      /no top-level "tabs"/,
    );
    expect(() => composeCollectionTabs([], [stripeTab])).toThrow(
      /isn't installed/,
    );
  });
});

describe("adapter registry", () => {
  it("loads adapters lazily, once, and replaces on re-register", async () => {
    let loads = 0;
    registerModAdapters({
      billing: [
        {
          slug: "billing-adapter-stripe",
          load: () => {
            loads += 1;
            return Promise.resolve({ adapter: { id: "stripe" } });
          },
        },
      ],
    });
    expect(loads).toBe(0);
    const first = await getModAdapters<{ id: string }>("billing");
    await getModAdapters("billing");
    expect(loads).toBe(1);
    expect(first.map((a) => a.adapter.id)).toEqual(["stripe"]);

    setModAdaptersForTest("billing", []);
    expect(await getModAdapters("billing")).toEqual([]);
    expect(await getModAdapters("unknown")).toEqual([]);
  });

  it("retries a failed load instead of caching the failure", async () => {
    let fail = true;
    registerModAdapters({
      chat: [
        {
          slug: "chat-adapter-x",
          load: () =>
            fail
              ? Promise.reject(new Error("server-only"))
              : Promise.resolve({ adapter: 1 }),
        },
      ],
    });
    await expect(getModAdapters("chat")).rejects.toThrow("server-only");
    fail = false;
    expect(await getModAdapters("chat")).toHaveLength(1);
  });
});

describe("connector broker", () => {
  it("is null until the host registers one", () => {
    expect(getConnectorBroker()).toBeNull();
    const broker = {
      startConnect: () => Promise.resolve({ status: "ok" as const, url: "x" }),
      status: () =>
        Promise.resolve({
          status: "not_connected" as const,
          message: "no",
        }),
      forward: () => Promise.resolve(new Response("{}")),
      setWebhookTarget: () =>
        Promise.resolve({ status: "ok" as const, secret: "whsec_x" }),
      disconnect: () => Promise.resolve({ status: "ok" as const }),
    };
    registerConnectorBroker(broker);
    expect(getConnectorBroker()).toBe(broker);
  });
});

describe("host services", () => {
  it("is null until the host registers, then returns what it registered", async () => {
    expect(getHostServices()).toBeNull();
    registerHostServices({
      getSessionClient: () => Promise.reject(new Error("unused")),
      getAuthSettings: () => Promise.reject(new Error("unused")),
      getBranding: () => Promise.resolve({ appName: "Acme" }),
    });
    expect(await getHostServices()?.getBranding()).toEqual({ appName: "Acme" });
  });
});

describe("connectors serving several modules", () => {
  it("picks each target's contract from one ./server, falling back to adapter", async () => {
    const server = {
      adapters: {
        projects: { id: "slack-projects" },
        chat: { id: "slack-chat" },
      },
    };
    registerModAdapters({
      projects: [
        {
          slug: "slack",
          load: () => Promise.resolve(pickModAdapter(server, "projects")),
        },
      ],
      chat: [
        {
          slug: "slack",
          load: () => Promise.resolve(pickModAdapter(server, "chat")),
        },
        {
          slug: "chat-adapter-x",
          load: () =>
            Promise.resolve(pickModAdapter({ adapter: { id: "x" } }, "chat")),
        },
      ],
      crm: [
        {
          slug: "slack",
          // No entry for crm: dropped like an adapter that exports nothing.
          load: () => Promise.resolve(pickModAdapter(server, "crm")),
        },
      ],
    });
    const ids = async (target: string) =>
      (await getModAdapters<{ id: string }>(target)).map(
        (a) => `${a.slug}:${a.adapter.id}`,
      );
    expect(await ids("projects")).toEqual(["slack:slack-projects"]);
    expect(await ids("chat")).toEqual(["slack:slack-chat", "chat-adapter-x:x"]);
    expect(await getModAdapters("crm")).toEqual([]);

    setModAdaptersForTest("chat", [{ slug: "slack", adapter: { id: "t" } }]);
    expect(await ids("chat")).toEqual(["slack:t"]);
  });
});

describe("module services", () => {
  it("is null until registered, then serves each module's services", async () => {
    expect(getModServices("chat")).toBeNull();
    const handleChannelMessage = (text: string) =>
      Promise.resolve(`re: ${text}`);
    registerModServices({ chat: { handleChannelMessage } });
    const chat = getModServices<{
      handleChannelMessage: (text: string) => Promise<string>;
    }>("chat");
    expect(await chat?.handleChannelMessage("hi")).toBe("re: hi");
    expect(getModServices("projects")).toBeNull();

    setModServicesForTest("projects", { ping: () => "pong" });
    expect(getModServices("projects")).not.toBeNull();
    setModServicesForTest("projects", null);
    expect(getModServices("projects")).toBeNull();
    registerModServices({});
    expect(getModServices("chat")).toBeNull();
  });
});
