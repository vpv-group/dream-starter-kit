import { describe, expect, it } from "vitest";

import type { WidgetInfo } from "../src/layout";
import {
  addable,
  addItem,
  audienceAllows,
  cleanLayout,
  manifestDefault,
  moveItem,
  parseLayout,
  removeItem,
  resizeItem,
  resolveLayout,
} from "../src/layout";

const widgets: WidgetInfo[] = [
  {
    key: "reminders:main",
    sizes: ["1x1", "2x1"],
    defaultSize: "1x1",
    defaultOrder: 30,
  },
  { key: "chat:main", sizes: ["1x1"], defaultSize: "1x1", defaultOrder: 20 },
  {
    key: "projects:tasks",
    sizes: ["2x1", "2x2"],
    defaultSize: "2x2",
    defaultOrder: null,
  },
];

describe("dashboard layouts", () => {
  it("builds the module default from default orders, skipping add-only widgets", () => {
    expect(manifestDefault(widgets).items).toEqual([
      { w: "chat:main", size: "1x1" },
      { w: "reminders:main", size: "1x1" },
    ]);
  });

  it("prefers the person's layout, then the staff default, then module defaults", () => {
    const mine = { v: 1, items: [{ w: "projects:tasks", size: "2x1" }] };
    const staff = { v: 1, items: [{ w: "reminders:main", size: "2x1" }] };
    expect(resolveLayout({ mine, staffDefault: staff, widgets })).toEqual({
      layout: { v: 1, items: [{ w: "projects:tasks", size: "2x1" }] },
      source: "mine",
    });
    expect(
      resolveLayout({ mine: null, staffDefault: staff, widgets }).source,
    ).toBe("staff");
    expect(
      resolveLayout({ mine: null, staffDefault: null, widgets }).source,
    ).toBe("modules");
  });

  it("drops unknown and duplicate widgets and fixes unsupported sizes", () => {
    const layout = parseLayout({
      v: 1,
      items: [
        { w: "gone:main", size: "1x1" },
        { w: "chat:main", size: "2x2" },
        { w: "chat:main", size: "1x1" },
        { w: "reminders:main", size: "huge" },
      ],
    });
    expect(layout && cleanLayout(layout, widgets).items).toEqual([
      { w: "chat:main", size: "1x1" },
    ]);
  });

  it("treats malformed rows as missing", () => {
    expect(parseLayout(null)).toBeNull();
    expect(parseLayout({ items: "nope" })).toBeNull();
  });

  it("adds, removes, resizes and moves widgets", () => {
    let layout = manifestDefault(widgets);
    expect(addable(layout, widgets).map((w) => w.key)).toEqual([
      "projects:tasks",
    ]);
    const tasks = widgets[2];
    if (!tasks) throw new Error("fixture");
    layout = addItem(layout, tasks);
    expect(layout.items.at(-1)).toEqual({ w: "projects:tasks", size: "2x2" });
    layout = resizeItem(layout, "projects:tasks", "2x1");
    layout = moveItem(layout, 2, 0);
    expect(layout.items.map((i) => `${i.w}@${i.size}`)).toEqual([
      "projects:tasks@2x1",
      "chat:main@1x1",
      "reminders:main@1x1",
    ]);
    layout = removeItem(layout, "chat:main");
    expect(layout.items).toHaveLength(2);
  });

  it("matches widget audiences to the viewer", () => {
    expect(audienceAllows("staff", false)).toBe(false);
    expect(audienceAllows("members", true)).toBe(false);
    expect(audienceAllows("everyone", false)).toBe(true);
  });
});
