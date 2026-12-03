import type { WidgetSize } from "@acme/mod-kit/react";

/**
 * Dashboard layouts (kit 2.13): pure logic shared by /a, the staff default
 * editor in /admin and the tests. A layout is an ordered list of widgets with
 * a size each; the grid places them in order (CSS grid, dense), so there are
 * no coordinates to keep valid.
 */

export interface LayoutItem {
  /** `<module>:<widget id>` */
  w: string;
  size: WidgetSize;
}

export interface DashboardLayout {
  v: 1;
  items: LayoutItem[];
}

/** What the layout logic needs to know about a widget. */
export interface WidgetInfo {
  key: string;
  sizes: WidgetSize[];
  defaultSize: WidgetSize;
  defaultOrder: number | null;
}

export const EMPTY_LAYOUT: DashboardLayout = { v: 1, items: [] };

const SIZES: readonly WidgetSize[] = ["1x1", "2x1", "2x2"];

/** Reads a stored layout defensively: anything malformed becomes null. */
export function parseLayout(raw: unknown): DashboardLayout | null {
  if (typeof raw !== "object" || raw === null) return null;
  const items = (raw as { items?: unknown }).items;
  if (!Array.isArray(items)) return null;
  const out: LayoutItem[] = [];
  for (const it of items) {
    if (typeof it !== "object" || it === null) continue;
    const { w, size } = it as { w?: unknown; size?: unknown };
    if (typeof w !== "string" || !SIZES.includes(size as WidgetSize)) continue;
    out.push({ w, size: size as WidgetSize });
  }
  return { v: 1, items: out };
}

/** The module defaults: every widget with a default order, at its default size. */
export function manifestDefault(widgets: WidgetInfo[]): DashboardLayout {
  return {
    v: 1,
    items: widgets
      .filter((w) => w.defaultOrder !== null)
      .sort(
        (a, b) =>
          (a.defaultOrder ?? 0) - (b.defaultOrder ?? 0) ||
          a.key.localeCompare(b.key),
      )
      .map((w) => ({ w: w.key, size: w.defaultSize })),
  };
}

/**
 * Keeps only widgets the person can see, once each, at a size the widget
 * supports (else its default size).
 */
export function cleanLayout(
  layout: DashboardLayout,
  widgets: WidgetInfo[],
): DashboardLayout {
  const byKey = new Map(widgets.map((w) => [w.key, w]));
  const seen = new Set<string>();
  const items: LayoutItem[] = [];
  for (const it of layout.items) {
    const w = byKey.get(it.w);
    if (!w || seen.has(it.w)) continue;
    seen.add(it.w);
    items.push({
      w: it.w,
      size: w.sizes.includes(it.size) ? it.size : w.defaultSize,
    });
  }
  return { v: 1, items };
}

export type LayoutSource = "mine" | "staff" | "modules";

/**
 * The layout to show: the person's own for this workspace, else the default
 * staff set, else the modules' defaults. Always cleaned against what the
 * person can see.
 */
export function resolveLayout(args: {
  mine: unknown;
  staffDefault: unknown;
  widgets: WidgetInfo[];
}): { layout: DashboardLayout; source: LayoutSource } {
  const mine = parseLayout(args.mine);
  if (mine) return { layout: cleanLayout(mine, args.widgets), source: "mine" };
  const staff = parseLayout(args.staffDefault);
  if (staff)
    return { layout: cleanLayout(staff, args.widgets), source: "staff" };
  return { layout: manifestDefault(args.widgets), source: "modules" };
}

/** Widgets not in the layout yet (for Add widget), in default order. */
export function addable(
  layout: DashboardLayout,
  widgets: WidgetInfo[],
): WidgetInfo[] {
  const used = new Set(layout.items.map((i) => i.w));
  return widgets
    .filter((w) => !used.has(w.key))
    .sort(
      (a, b) =>
        (a.defaultOrder ?? Number.MAX_SAFE_INTEGER) -
          (b.defaultOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.key.localeCompare(b.key),
    );
}

export function addItem(
  layout: DashboardLayout,
  widget: WidgetInfo,
): DashboardLayout {
  if (layout.items.some((i) => i.w === widget.key)) return layout;
  return {
    v: 1,
    items: [...layout.items, { w: widget.key, size: widget.defaultSize }],
  };
}

export function removeItem(
  layout: DashboardLayout,
  key: string,
): DashboardLayout {
  return { v: 1, items: layout.items.filter((i) => i.w !== key) };
}

export function resizeItem(
  layout: DashboardLayout,
  key: string,
  size: WidgetSize,
): DashboardLayout {
  return {
    v: 1,
    items: layout.items.map((i) => (i.w === key ? { ...i, size } : i)),
  };
}

export function moveItem(
  layout: DashboardLayout,
  from: number,
  to: number,
): DashboardLayout {
  const items = [...layout.items];
  const [moved] = items.splice(from, 1);
  if (!moved) return layout;
  items.splice(Math.max(0, Math.min(to, items.length)), 0, moved);
  return { v: 1, items };
}

export function sameLayout(a: DashboardLayout, b: DashboardLayout): boolean {
  return (
    a.items.length === b.items.length &&
    a.items.every((it, i) => {
      const other = b.items[i];
      return other?.w === it.w && other.size === it.size;
    })
  );
}

/** Who may add a widget, by its audience. Staff previewing as a member count as members. */
export function audienceAllows(
  audience: "everyone" | "staff" | "members",
  viewerIsStaff: boolean,
): boolean {
  if (audience === "staff") return viewerIsStaff;
  if (audience === "members") return !viewerIsStaff;
  return true;
}

export const SIZE_LABELS: Record<WidgetSize, string> = {
  "1x1": "Small (1×1)",
  "2x1": "Wide (2×1)",
  "2x2": "Large (2×2)",
};
