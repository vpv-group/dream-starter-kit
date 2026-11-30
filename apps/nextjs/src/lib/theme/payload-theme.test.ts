import { describe, expect, it } from "vitest";

import type { AdminFontFamilies } from "./payload-theme";
import { contrast, parseOklch } from "./color";
import { darkDefaults, DEFAULT_RADIUS, lightDefaults } from "./defaults";
import {
  buildAdminTheme,
  ELEVATION_STEPS,
  elevationScale,
  MIN_TEXT_CONTRAST,
  parseThemeColor,
  STATUS_STEPS,
  statusScale,
  themeToPayloadCss,
} from "./payload-theme";

const fonts: AdminFontFamilies = {
  sans: '"Geist", "Geist Fallback", ui-sans-serif, system-ui, sans-serif',
  serif: '"Instrument Serif", ui-serif, Georgia, serif',
  mono: '"Geist Mono", ui-monospace, Menlo, monospace',
};

const LIGHT = 'html:not([data-theme="dark"])';
const DARK = 'html[data-theme="dark"]';

/** The declarations of the first rule with exactly this selector. */
function rule(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {\n`);
  if (start === -1) return "";
  return css.slice(start, css.indexOf("\n}", start));
}

const color = (name: keyof typeof lightDefaults, mode: "light" | "dark") =>
  parseOklch((mode === "light" ? lightDefaults : darkDefaults)[name] ?? "");

describe("parseThemeColor", () => {
  it("reads oklch and hex, and rejects anything else", () => {
    expect(parseThemeColor("oklch(0.53 0.14 155)")).toEqual({
      l: 0.53,
      c: 0.14,
      h: 155,
    });
    expect(parseThemeColor("oklch(53% 0.14 155deg / 0.5)")?.l).toBeCloseTo(
      0.53,
    );
    expect(parseThemeColor("#fff")?.l).toBeCloseTo(1, 2);
    expect(parseThemeColor("red")).toBeNull();
    expect(parseThemeColor("oklch(1 0 0); } body { display: none")).toBeNull();
    expect(parseThemeColor(null)).toBeNull();
  });
});

describe("elevationScale", () => {
  it.each(["light", "dark"] as const)(
    "runs from the background to the text color and past it (%s)",
    (mode) => {
      const background = color("background", mode);
      const foreground = color("foreground", mode);
      const scale = elevationScale(background, foreground, mode);

      expect(Object.keys(scale)).toHaveLength(ELEVATION_STEPS.length);
      expect(scale[0]?.l).toBeCloseTo(background.l, 5);
      expect(scale[800]?.l).toBeCloseTo(foreground.l, 5);
      expect(scale[1000]?.l).toBe(mode === "light" ? 0 : 1);

      // Each step moves further from the background than the one before.
      const direction = mode === "light" ? -1 : 1;
      for (let i = 1; i < ELEVATION_STEPS.length; i++) {
        const previous = scale[ELEVATION_STEPS[i - 1] ?? 0]?.l ?? 0;
        const current = scale[ELEVATION_STEPS[i] ?? 0]?.l ?? 0;
        expect((current - previous) * direction).toBeGreaterThan(0);
      }
    },
  );

  it("keeps the text color's hue when the background is colorless", () => {
    const scale = elevationScale(
      { l: 1, c: 0, h: 0 },
      { l: 0.2, c: 0.03, h: 268 },
      "light",
    );
    expect(scale[400]?.h).toBeCloseTo(268, 5);
  });
});

describe("statusScale", () => {
  it.each(["light", "dark"] as const)(
    "puts the base color at 500, fills near the background and labels near the text (%s)",
    (mode) => {
      const background = color("background", mode);
      const foreground = color("foreground", mode);
      const base = color("primary", mode);
      const scale = statusScale(base, background, foreground, mode);

      expect(Object.keys(scale)).toHaveLength(STATUS_STEPS.length);
      expect(scale[500]).toEqual(base);
      // A pill: fill at 150, label at 800 (Payload's .pill--style-success).
      expect(
        contrast(scale[800] ?? base, scale[150] ?? base),
      ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      // A banner: fill at 100, label at 600 (Payload's .banner--type-success).
      expect(
        contrast(scale[600] ?? base, scale[100] ?? base),
      ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );
});

describe("buildAdminTheme", () => {
  // The built-in theme is the site's own (theme.css + defaults.ts), and a
  // site's brand may keep Payload's button colors (the contrast guard), so
  // this follows the defaults; the rule itself is tested on fixed colors below.
  it("themes both modes from the built-in theme", () => {
    const theme = buildAdminTheme(null, fonts);
    for (const [mode, defaults] of [
      ["light", lightDefaults],
      ["dark", darkDefaults],
    ] as const) {
      const report = theme.modes[mode];
      expect(report.themed).toBe(true);
      const primary = parseThemeColor(defaults.primary ?? "");
      const onPrimary = parseThemeColor(defaults.primaryForeground ?? "");
      if (!primary || !onPrimary) throw new Error(`unreadable ${mode} primary`);
      const brandButton = contrast(onPrimary, primary) >= MIN_TEXT_CONTRAST;
      expect(report.brandButton).toBe(brandButton);
      expect(report.issues.map((issue) => issue.check)).toEqual(
        brandButton ? [] : ["button-contrast"],
      );
    }
  });

  it("brands the primary button only when its words stay readable", () => {
    const withPrimary = (primary: string) =>
      buildAdminTheme(
        { colorsLight: { primary, primaryForeground: "oklch(1 0 0)" } },
        fonts,
      ).modes.light;
    expect(withPrimary("oklch(0.45 0.2 264)")).toMatchObject({
      brandButton: true,
      issues: [],
    });
    const pale = withPrimary("oklch(0.8 0.12 155)");
    expect(pale.brandButton).toBe(false);
    expect(pale.issues.map((issue) => issue.check)).toEqual([
      "button-contrast",
    ]);
  });

  it("emits every Payload variable for each mode under Payload's own selectors", () => {
    const css = themeToPayloadCss(null, fonts);
    for (const selector of [LIGHT, DARK]) {
      const body = rule(css, selector);
      for (const step of ELEVATION_STEPS) {
        expect(body).toContain(`--theme-elevation-${step}: oklch(`);
      }
      // 500 included: Payload's dark block leaves it undefined.
      for (const step of STATUS_STEPS) {
        expect(body).toContain(`--theme-success-${step}: oklch(`);
        expect(body).toContain(`--theme-error-${step}: oklch(`);
      }
      for (const name of [
        "theme-bg",
        "theme-text",
        "theme-input-bg",
        "theme-border-color",
        "accessibility-outline",
      ]) {
        expect(body).toContain(`--${name}: `);
      }
      // Warning stays Payload's.
      expect(body).not.toContain("--theme-warning-");
    }
    // Light never leaks into dark: nothing themed sits on a bare :root.
    expect(rule(css, ":root")).not.toContain("--theme-");
  });

  it("uses the theme's own values for the page, the text and the button", () => {
    const css = themeToPayloadCss(
      { colorsLight: { background: "#ffffff", primary: "oklch(0.5 0.2 280)" } },
      fonts,
    );
    expect(rule(css, LIGHT)).toContain("--theme-bg: oklch(1 0 0);");
    expect(
      rule(css, `${LIGHT} .btn--style-primary:not(.btn--disabled)`),
    ).toContain("--bg-color: oklch(0.5 0.2 280);");
    // The success scale is built from the same primary.
    expect(rule(css, LIGHT)).toContain(
      "--theme-success-500: oklch(0.5 0.2 280);",
    );
  });

  it("sets fonts and radius from the theme", () => {
    const body = rule(themeToPayloadCss({ radius: "8px" }, fonts), ":root");
    expect(body).toContain(`--font-body: ${fonts.sans};`);
    expect(body).toContain(`--font-serif: ${fonts.serif};`);
    expect(body).toContain(`--font-mono: ${fonts.mono};`);
    expect(body).toContain("--style-radius-s: max(2px, calc(8px - 4px));");
    expect(body).toContain("--style-radius-l: 8px;");
  });

  it("falls back to Payload's colors for a mode whose text is hard to read", () => {
    const theme = buildAdminTheme(
      {
        colorsDark: {
          background: "oklch(0.3 0 0)",
          foreground: "oklch(0.5 0 0)",
        },
      },
      fonts,
    );
    expect(theme.modes.dark.themed).toBe(false);
    expect(theme.modes.dark.issues[0]?.check).toBe("text-contrast");
    expect(theme.modes.dark.issues[0]?.ratio).toBeLessThan(MIN_TEXT_CONTRAST);
    expect(rule(theme.css, DARK)).not.toContain("--theme-");
    expect(theme.css).not.toContain(`${DARK} .btn--style-primary`);
    // Light is unaffected.
    expect(theme.modes.light.themed).toBe(true);
    expect(rule(theme.css, LIGHT)).toContain("--theme-elevation-0: ");
  });

  it("falls back when a core color isn't a color it can read", () => {
    const theme = buildAdminTheme(
      { colorsLight: { foreground: "var(--something)" } },
      fonts,
    );
    expect(theme.modes.light).toEqual({
      themed: false,
      brandButton: false,
      issues: [{ check: "unreadable-color" }],
    });
  });

  it("keeps Payload's button when the label wouldn't read on the primary color", () => {
    const theme = buildAdminTheme(
      {
        colorsLight: {
          primary: "oklch(0.9 0.1 100)",
          primaryForeground: "oklch(1 0 0)",
        },
      },
      fonts,
    );
    expect(theme.modes.light.themed).toBe(true);
    expect(theme.modes.light.brandButton).toBe(false);
    expect(theme.modes.light.issues[0]?.check).toBe("button-contrast");
    expect(theme.css).not.toContain(`${LIGHT} .btn--style-primary`);
  });

  it("never themes a disabled button", () => {
    const css = themeToPayloadCss(null, fonts);
    expect(css).toContain(".btn--style-primary:not(.btn--disabled) {");
    expect(css).not.toMatch(/\.btn--style-primary \{/);
  });

  it("keeps Payload's colors when Admin Colors is Payload Default", () => {
    const theme = buildAdminTheme({ adminColors: "payload" }, fonts);
    expect(theme.modes.light.themed).toBe(false);
    expect(theme.modes.dark.themed).toBe(false);
    expect(theme.css).not.toContain("--theme-");
    expect(theme.css).not.toContain(".btn--style-primary");
    // Fonts still follow the theme.
    expect(rule(theme.css, ":root")).toContain("--font-body: ");
  });

  it("can't be broken out of by a stored value", () => {
    const css = themeToPayloadCss(
      {
        radius: "1px; } body { display: none } :root {",
        colorsLight: { card: "red; } html { display: none" },
      },
      {
        ...fonts,
        sans: "Geist; } * { display: none } :root { --x: 1",
      },
    );
    // The injected rule openers are gone, so nothing new can start a rule.
    expect(css).not.toMatch(/(body|html|\*) \{ display/);
    expect(css).not.toContain("display: none }");
    // An invalid radius falls back to the default.
    expect(rule(css, ":root")).toContain(
      `--style-radius-l: ${DEFAULT_RADIUS};`,
    );
  });
});
