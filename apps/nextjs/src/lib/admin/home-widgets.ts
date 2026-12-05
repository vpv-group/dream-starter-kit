import type {
  PayloadRequest,
  Widget,
  WidgetInstance,
  WidgetWidth,
} from "payload";

import type { ModHomeWidget } from "../../mod/registry.payload.generated";
import { isModuleDisabledCached } from "../mod/disabled-cache";

/**
 * The admin Home: which widgets exist and where they start
 * (docs/design/admin-navigation/PLAN.md §18), on Payload's own dashboard
 * (`admin.dashboard`). Staff can rearrange, resize, add and remove widgets;
 * Payload saves the layout per user, and Reset Layout returns to this one.
 *
 * Pure config: payload.config.ts imports it, so nothing server-only here.
 * The widgets themselves are server components in payload/components/home.
 */
const HOME = "~/payload/components/home";

type Audience = "admin" | "staff";

interface HomeWidget extends Widget {
  /** Who gets it in their default layout. Each widget also checks access. */
  audience: Audience;
  /** Its width in the default layout. */
  width: WidgetWidth;
  /** Position in the default layout (lower first). */
  order: number;
  /**
   * Admins don't get it by default (their row of tiles is full); other
   * staff do. Anyone can add it from Add Widget.
   */
  staffOnlyDefault?: boolean;
  /** The module it belongs to: left out while that module is disabled. */
  module?: string;
  /** Left out of the default layout (still in Add Widget). */
  notByDefault?: boolean;
}

const CORE_WIDGETS: HomeWidget[] = [
  {
    // Shown only while an update is available or under way (it hides
    // itself otherwise): payload/components/home/UpdatesWidget.tsx.
    slug: "updates",
    label: "Updates",
    Component: `${HOME}/UpdatesWidget#UpdatesWidget`,
    minWidth: "medium",
    audience: "admin",
    width: "full",
    order: 5,
  },
  {
    slug: "attention",
    label: "Needs Attention",
    Component: `${HOME}/AttentionWidget#AttentionWidget`,
    minWidth: "medium",
    audience: "staff",
    width: "full",
    order: 10,
  },
  {
    slug: "members",
    label: "Members",
    Component: `${HOME}/StatWidgets#MembersStat`,
    maxWidth: "medium",
    audience: "admin",
    width: "x-small",
    order: 20,
  },
  {
    slug: "published",
    label: "Published This Week",
    Component: `${HOME}/StatWidgets#PublishedStat`,
    maxWidth: "medium",
    audience: "staff",
    staffOnlyDefault: true,
    width: "x-small",
    order: 21,
  },
  {
    slug: "setup",
    label: "Finish Setting Up",
    Component: `${HOME}/SetupWidget#SetupWidget`,
    minWidth: "small",
    audience: "admin",
    width: "medium",
    order: 40,
  },
  {
    slug: "recent-drafts",
    label: "Recent Drafts",
    Component: `${HOME}/ListWidgets#RecentDraftsWidget`,
    minWidth: "small",
    audience: "staff",
    width: "medium",
    order: 50,
  },
  {
    slug: "latest-comments",
    label: "Latest Comments",
    Component: `${HOME}/ListWidgets#LatestCommentsWidget`,
    minWidth: "small",
    audience: "staff",
    width: "medium",
    order: 60,
  },
];

/** Payload's built-in list of every collection, kept at the foot of Home. */
const COLLECTIONS_WIDGET = "collections";

/**
 * A module's own widget component (manifest `dashboard.admin`, kit 2.13),
 * rendered through the kit's ModComponent wrapper so Payload's import map
 * never changes when modules come and go (same path as `modAdminComponent`
 * in @acme/mod-kit/payload; kept literal so this file stays pure config).
 */
const MOD_COMPONENT_PATH = "~/payload/components/ModComponent#ModComponent";

function moduleWidget(widget: ModHomeWidget, index: number): HomeWidget {
  if (widget.kind === "component") {
    return {
      slug: widget.slug,
      label: widget.label,
      Component: {
        path: MOD_COMPONENT_PATH,
        clientProps: { module: widget.module, name: widget.component ?? "" },
      },
      ...(widget.minWidth ? { minWidth: widget.minWidth } : {}),
      ...(widget.maxWidth ? { maxWidth: widget.maxWidth } : {}),
      audience: widget.audience,
      module: widget.module,
      notByDefault: widget.home === false,
      width: widget.width ?? "small",
      // Manifest order, ties in registry order.
      order: (widget.order ?? 100) + index / 1000,
    };
  }
  return widget.kind === "stat"
    ? {
        slug: widget.slug,
        label: widget.label,
        Component: `${HOME}/StatWidgets#ModuleStat`,
        maxWidth: "medium",
        audience: widget.audience,
        module: widget.module,
        notByDefault: widget.home === false,
        width: "x-small",
        // After the kit's own tiles, in manifest order.
        order: 22 + index / 100,
      }
    : {
        slug: widget.slug,
        label: widget.label,
        Component: `${HOME}/ModuleCardWidget#ModuleCardWidget`,
        maxWidth: "large",
        audience: widget.audience,
        module: widget.module,
        // Two cards sit beside Latest Comments.
        width: "x-small",
        order: 70 + index / 100,
      };
}

/**
 * `admin.dashboard` for the Payload config: the kit's widgets plus the
 * installed modules' tiles, cards and widget components (the generated
 * `modHomeWidgets`).
 */
export function buildHomeDashboard(modWidgets: ModHomeWidget[]): {
  widgets: Widget[];
  defaultLayout: (args: { req: PayloadRequest }) => Promise<WidgetInstance[]>;
} {
  const all = [...CORE_WIDGETS, ...modWidgets.map(moduleWidget)].sort(
    (a, b) => a.order - b.order,
  );
  return {
    widgets: all.map(
      ({
        audience: _a,
        width: _w,
        order: _o,
        staffOnlyDefault: _s,
        module: _m,
        notByDefault: _n,
        ...widget
      }) => widget,
    ),
    defaultLayout: async ({ req }) => {
      const admin = isAdmin(req);
      return defaultHomeLayout(all, {
        admin,
        isModuleDisabled: isModuleDisabledCached,
        // The setup guide only takes room while there is something to do.
        showSetup: admin && (await setupIsOpen(req)),
      });
    },
  };
}

function isAdmin(req: PayloadRequest): boolean {
  return (
    (req.user as { roles?: string[] | null } | null)?.roles ?? []
  ).includes("admin");
}

/**
 * This admin's Finish Setting Up guide: whether it's still open (steps left
 * and not dismissed) and how far along it is. Loaded on demand: the Payload
 * CLI reads this file and can't load server-only code. A failure counts as
 * open, at the start.
 */
export async function getSetupStatus(
  req: PayloadRequest,
): Promise<{ open: boolean; done: number; total: number }> {
  try {
    const [{ getSetupSteps }, { setupProgress }] = await Promise.all([
      import("./setup-server"),
      import("./setup"),
    ]);
    const { steps, dismissed } = await getSetupSteps(req);
    const { done, total, complete } = setupProgress(steps);
    return { open: !dismissed && !complete, done, total };
  } catch {
    return { open: true, done: 0, total: 0 };
  }
}

/** Whether this admin's Finish Setting Up guide still has steps (and wasn't dismissed). */
export async function setupIsOpen(req: PayloadRequest): Promise<boolean> {
  return (await getSetupStatus(req)).open;
}

type LayoutWidget = Pick<
  HomeWidget,
  "slug" | "audience" | "width" | "staffOnlyDefault" | "module" | "notByDefault"
>;

/** The starting layout for an admin, or for other staff. */
export function defaultHomeLayout(
  widgets: LayoutWidget[],
  opts: {
    admin: boolean;
    isModuleDisabled?: (slug: string) => boolean;
    showSetup?: boolean;
  },
): WidgetInstance[] {
  const included = (w: LayoutWidget) => {
    if (w.module && opts.isModuleDisabled?.(w.module)) return false;
    if (w.notByDefault) return false;
    if (w.slug === "setup") return opts.admin && opts.showSetup !== false;
    return opts.admin ? !w.staffOnlyDefault : w.audience === "staff";
  };
  // A site still being set up (W7) starts with the guide, full width:
  // it's the work that matters first.
  const shown = widgets.filter(included);
  const setup = shown.filter((w) => w.slug === "setup");
  return [
    ...setup.map((w) => ({ widgetSlug: w.slug, width: "full" })),
    ...shown
      .filter((w) => w.slug !== "setup")
      .map((w) => ({ widgetSlug: w.slug, width: w.width })),
    { widgetSlug: COLLECTIONS_WIDGET, width: "full" },
  ] as WidgetInstance[];
}
