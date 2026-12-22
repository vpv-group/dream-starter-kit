import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ModSlotsProvider } from "@acme/mod-kit/react";

import { AppBannerSlot, AppHeaderSlot } from "~/components/app-shell-slots";

// The app's components use the automatic JSX runtime (Next compiles them);
// this node test run compiles JSX to `React.createElement`, so it needs the
// global.
(globalThis as { React?: unknown }).React = React;

/**
 * The app shell's header and banner slots (docs/MODULES.md → Slots): a
 * module fills `app.header` / `app.banner` with `slots.web`, and the shell
 * renders its component there, or nothing when no enabled module fills it.
 */
function render(
  Slot: React.ComponentType,
  slots: Record<string, React.ComponentType<Record<string, unknown>>>,
) {
  return renderToStaticMarkup(
    React.createElement(ModSlotsProvider, {
      slots,
      children: React.createElement(Slot),
    }),
  );
}

const Switcher = () =>
  React.createElement("button", { "data-testid": "switcher" }, "Switch");
const Banner = () =>
  React.createElement("div", { role: "status" }, "Acting for another account");

describe("app shell slots", () => {
  it("render nothing when no module fills them", () => {
    expect(render(AppHeaderSlot, {})).toBe("");
    expect(render(AppBannerSlot, {})).toBe("");
  });

  it("render the module filling app.header", () => {
    const html = render(AppHeaderSlot, { "app.header": Switcher });
    expect(html).toContain('data-testid="switcher"');
    // The banner slot stays empty: each slot only shows its own fill.
    expect(render(AppBannerSlot, { "app.header": Switcher })).toBe("");
  });

  it("render the module filling app.banner", () => {
    const html = render(AppBannerSlot, { "app.banner": Banner });
    expect(html).toContain("Acting for another account");
    expect(render(AppHeaderSlot, { "app.banner": Banner })).toBe("");
  });
});
