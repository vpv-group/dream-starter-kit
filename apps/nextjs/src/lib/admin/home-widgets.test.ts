import { describe, expect, it } from "vitest";

import type { ModHomeWidget } from "../../mod/registry.payload.generated";
import { buildHomeDashboard, defaultHomeLayout } from "./home-widgets";

const modWidgets: ModHomeWidget[] = [
  {
    slug: "billing-subscriptions",
    module: "billing",
    kind: "stat",
    id: "subscriptions",
    label: "Active Subscriptions",
    audience: "admin",
  },
  {
    slug: "module-billing",
    module: "billing",
    kind: "card",
    id: "card",
    label: "Billing",
    audience: "admin",
  },
];

const slugs = (layout: { widgetSlug: string }[]) =>
  layout.map((w) => w.widgetSlug);

describe("home dashboard", () => {
  const { widgets } = buildHomeDashboard(modWidgets);

  it("registers the kit's widgets and the modules', with Payload-only fields", () => {
    expect(widgets.map((w) => w.slug)).toEqual([
      "updates",
      "attention",
      "members",
      "published",
      "billing-subscriptions",
      "setup",
      "recent-drafts",
      "latest-comments",
      "module-billing",
    ]);
    // Our layout hints never reach Payload's widget config.
    for (const widget of widgets) {
      expect(Object.keys(widget)).not.toContain("audience");
      expect(Object.keys(widget)).not.toContain("order");
    }
    // Module widgets are drawn by the kit's own components.
    expect(
      widgets.find((w) => w.slug === "billing-subscriptions")?.Component,
    ).toBe("~/payload/components/home/StatWidgets#ModuleStat");
    expect(widgets.find((w) => w.slug === "module-billing")?.Component).toBe(
      "~/payload/components/home/ModuleCardWidget#ModuleCardWidget",
    );
  });

  const layoutInput = [
    { slug: "attention", audience: "staff", width: "full" },
    { slug: "members", audience: "admin", width: "x-small" },
    {
      slug: "published",
      audience: "staff",
      width: "x-small",
      staffOnlyDefault: true,
    },
    {
      slug: "billing-subscriptions",
      audience: "admin",
      width: "x-small",
      module: "billing",
    },
    { slug: "setup", audience: "admin", width: "medium" },
    { slug: "recent-drafts", audience: "staff", width: "medium" },
  ] as const;

  it("starts a new site's admin with the setup guide, then the numbers", () => {
    const layout = defaultHomeLayout([...layoutInput], { admin: true });
    expect(slugs(layout)).toEqual([
      "setup",
      "attention",
      "members",
      "billing-subscriptions",
      "recent-drafts",
      "collections",
    ]);
    expect(layout[0]?.width).toBe("full");
  });

  it("starts other staff without members, commerce or setup", () => {
    expect(
      slugs(defaultHomeLayout([...layoutInput], { admin: false })),
    ).toEqual(["attention", "published", "recent-drafts", "collections"]);
  });

  it("leaves out a disabled module's widgets and a finished setup guide", () => {
    expect(
      slugs(
        defaultHomeLayout([...layoutInput], {
          admin: true,
          isModuleDisabled: (slug) => slug === "billing",
          showSetup: false,
        }),
      ),
    ).toEqual(["attention", "members", "recent-drafts", "collections"]);
  });

  it("keeps a module's page-only tiles off the default Home", () => {
    expect(
      slugs(
        defaultHomeLayout(
          [
            { slug: "attention", audience: "staff", width: "full" },
            {
              slug: "chat-messages",
              audience: "admin",
              width: "x-small",
              module: "chat",
              notByDefault: true,
            },
          ],
          { admin: true, showSetup: false },
        ),
      ),
    ).toEqual(["attention", "collections"]);
  });

  it("renders a module's widget component through ModComponent, at its width", () => {
    const component: ModHomeWidget = {
      slug: "billing-revenue-trend",
      module: "billing",
      kind: "component",
      id: "revenue-trend",
      label: "Revenue Trend",
      audience: "staff",
      order: 55,
      component: "RevenueTrendWidget",
      width: "medium",
      minWidth: "small",
    };
    const built = buildHomeDashboard([component]);
    const widget = built.widgets.find(
      (w) => w.slug === "billing-revenue-trend",
    );
    expect(widget).toMatchObject({
      label: "Revenue Trend",
      minWidth: "small",
      Component: {
        path: "~/payload/components/ModComponent#ModComponent",
        clientProps: { module: "billing", name: "RevenueTrendWidget" },
      },
    });
    expect(widget).not.toHaveProperty("maxWidth");
    const layout = defaultHomeLayout(
      [
        { slug: "recent-drafts", audience: "staff", width: "medium" },
        {
          slug: "billing-revenue-trend",
          audience: "staff",
          width: "medium",
          module: "billing",
        },
      ],
      { admin: false },
    );
    expect(layout).toContainEqual({
      widgetSlug: "billing-revenue-trend",
      width: "medium",
    });
  });
});
