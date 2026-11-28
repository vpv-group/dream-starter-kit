/**
 * Turns the site theme (the `theme-settings` global, or the built-in defaults)
 * into CSS for the Payload admin, using Payload's own CSS variables: the
 * elevation scale, text/background/border, the status scales, fonts and radius.
 * Payload keeps its layout, components and density; the theme supplies colors
 * and type. See docs/design/admin-navigation/PLAN.md §13.
 *
 * Payload declares its variables inside `@layer payload-default`, so this
 * unlayered output always wins. Light values are scoped to
 * `html:not([data-theme="dark"])` and dark values to `html[data-theme="dark"]`
 * (the attribute Payload sets), so a mode that falls back to Payload's
 * defaults is simply left out.
 *
 * Pure and dependency-free: it runs on the server (ThemeStyleProvider) and in
 * the browser (the Theme Settings preview and contrast check).
 */
import type { Oklch } from "./color";
import type { ThemeSettingsInput } from "./defaults";
import { contrast, formatOklch, hexToOklch, mix, withL } from "./color";
import { COLOR_TOKENS, DEFAULT_RADIUS } from "./defaults";

export type AdminMode = "light" | "dark";

/** Literal `font-family` values for the admin (see ./fonts `resolveAdminFonts`). */
export interface AdminFontFamilies {
  sans: string;
  serif: string;
  mono: string;
}

/** Why a mode (or its primary button) isn't themed. */
export interface AdminThemeIssue {
  check: "unreadable-color" | "text-contrast" | "button-contrast";
  /** The contrast ratio that failed, when the check is a contrast check. */
  ratio?: number;
}

export interface AdminModeReport {
  /** The theme's colors are applied to this mode. */
  themed: boolean;
  /** The primary button takes the theme's primary color in this mode. */
  brandButton: boolean;
  issues: AdminThemeIssue[];
}

export interface AdminTheme {
  css: string;
  modes: Record<AdminMode, AdminModeReport>;
}

/** WCAG AA for normal-size text. */
export const MIN_TEXT_CONTRAST = 4.5;

/** Payload's elevation steps: 0, 50, … 1000. */
export const ELEVATION_STEPS = Array.from({ length: 21 }, (_, i) => i * 50);
/** Payload's status-scale steps: 50, 100, … 950. */
export const STATUS_STEPS = Array.from({ length: 19 }, (_, i) => (i + 1) * 50);

const MODE_SELECTOR: Record<AdminMode, string> = {
  light: 'html:not([data-theme="dark"])',
  dark: 'html[data-theme="dark"]',
};

/** Strip anything that could break out of a CSS declaration. */
function sanitize(value: string): string {
  return value.replace(/[{}<>;]/g, "").trim();
}

/** Parse a stored color (`oklch(L C H)` or hex). `null` when it's neither. */
export function parseThemeColor(
  value: string | null | undefined,
): Oklch | null {
  const text = value?.trim() ?? "";
  if (/^#?[0-9a-fA-F]{3}$|^#?[0-9a-fA-F]{6}$/.test(text)) {
    return hexToOklch(text);
  }
  const m =
    /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*(?:\/[^)]*)?\)$/i.exec(
      text,
    );
  if (!m) return null;
  const l = parseFloat(m[1] ?? "") / (m[2] ? 100 : 1);
  const c = parseFloat(m[3] ?? "");
  const h = parseFloat(m[4] ?? "");
  if (![l, c, h].every(Number.isFinite)) return null;
  return { l, c, h };
}

/** Mix two colors. A colorless end borrows the other end's hue, so a tinted
 *  color fades to white or black without drifting through other hues. */
function blend(a: Oklch, b: Oklch, t: number): Oklch {
  const colorless = (color: Oklch) => color.c < 0.002;
  return mix(
    colorless(a) ? { ...a, h: b.h } : a,
    colorless(b) ? { ...b, h: a.h } : b,
    t,
  );
}

/**
 * Payload's elevation scale for one mode: step 0 is the background, step 800
 * the text color, and 850–1000 go on to the mode's extreme (black in light,
 * white in dark). Light mode eases the low steps so surfaces and borders stay
 * as subtle as Payload's own; dark mode is linear, like Payload's.
 */
export function elevationScale(
  background: Oklch,
  foreground: Oklch,
  mode: AdminMode,
): Record<number, Oklch> {
  const exponent = mode === "light" ? 1.25 : 1;
  const extreme: Oklch = { l: mode === "light" ? 0 : 1, c: 0, h: foreground.h };
  const scale: Record<number, Oklch> = {};
  for (const step of ELEVATION_STEPS) {
    scale[step] =
      step <= 800
        ? blend(background, foreground, (step / 800) ** exponent)
        : blend(foreground, extreme, (step - 800) / 200);
  }
  return scale;
}

/**
 * A Payload status scale (success, error) for one mode, built around `base` at
 * step 500. Low steps sit near the background (pill and banner fills); high
 * steps sit near the text color (their labels).
 */
export function statusScale(
  base: Oklch,
  background: Oklch,
  foreground: Oklch,
  mode: AdminMode,
): Record<number, Oklch> {
  const light = mode === "light";
  const low: Oklch = {
    l: background.l + (light ? -0.015 : 0.03),
    c: base.c * (light ? 0.15 : 0.25),
    h: base.h,
  };
  const high: Oklch = {
    l: foreground.l + (light ? 0.02 : -0.02),
    c: base.c * (light ? 0.6 : 0.5),
    h: base.h,
  };
  const scale: Record<number, Oklch> = {};
  for (const step of STATUS_STEPS) {
    scale[step] =
      step <= 500
        ? mix(low, base, (step / 500) ** (light ? 2 : 1.5))
        : mix(base, high, (step - 500) / 450);
  }
  return scale;
}

function declarations(pairs: [name: string, value: string][]): string {
  return pairs.map(([name, value]) => `  --${name}: ${value};`).join("\n");
}

function block(selector: string, body: string): string {
  return body ? `${selector} {\n${body}\n}` : "";
}

/** A CSS length the theme may set as its radius (`0.625rem`, `8px`). */
function radiusValue(value: string | null | undefined): string {
  const text = value?.trim() ?? "";
  return /^\d*\.?\d+(px|rem|em)$/.test(text) ? text : DEFAULT_RADIUS;
}

interface ModeColors {
  values: Record<string, string>;
  parsed: Record<string, Oklch | null>;
}

function modeColors(
  settings: ThemeSettingsInput | null,
  mode: AdminMode,
): ModeColors {
  const stored =
    (mode === "light" ? settings?.colorsLight : settings?.colorsDark) ?? {};
  const values: Record<string, string> = {};
  const parsed: Record<string, Oklch | null> = {};
  for (const token of COLOR_TOKENS) {
    const value = stored[token.field] ?? token[mode];
    values[token.field] = value;
    parsed[token.field] =
      parseThemeColor(value) ?? parseThemeColor(token[mode]);
  }
  // The four the admin is built from must be the stored value itself, not a
  // silent fallback: an unreadable one sends the mode back to Payload's colors.
  for (const field of ["background", "foreground", "primary", "destructive"]) {
    parsed[field] = parseThemeColor(values[field]);
  }
  return { values, parsed };
}

interface ModeOutput {
  report: AdminModeReport;
  variables: string;
  button: string;
}

function themeMode(colors: ModeColors, mode: AdminMode): ModeOutput {
  const { background, foreground, primary, destructive } = colors.parsed;
  const issues: AdminThemeIssue[] = [];

  if (!background || !foreground || !primary || !destructive) {
    issues.push({ check: "unreadable-color" });
    return {
      report: { themed: false, brandButton: false, issues },
      variables: "",
      button: "",
    };
  }

  const elevation = elevationScale(background, foreground, mode);
  // Text must read on the page and on the raised surfaces Payload draws
  // (cards at 50, hovered rows and pills at 100).
  const textRatio = Math.min(
    contrast(foreground, background),
    contrast(foreground, elevation[100] ?? background),
  );
  if (textRatio < MIN_TEXT_CONTRAST) {
    issues.push({ check: "text-contrast", ratio: textRatio });
    return {
      report: { themed: false, brandButton: false, issues },
      variables: "",
      button: "",
    };
  }

  const success = statusScale(primary, background, foreground, mode);
  const error = statusScale(destructive, background, foreground, mode);
  const color = (value: Oklch | null | undefined, fallback: Oklch) =>
    formatOklch(value ?? fallback);

  const pairs: [string, string][] = [
    ["theme-bg", formatOklch(background)],
    ["theme-text", formatOklch(foreground)],
    [
      "theme-input-bg",
      color(mode === "light" ? elevation[0] : elevation[50], background),
    ],
    [
      "theme-border-color",
      color(colors.parsed.border, elevation[150] ?? foreground),
    ],
    ...ELEVATION_STEPS.map((step): [string, string] => [
      `theme-elevation-${step}`,
      color(elevation[step], foreground),
    ]),
    ...STATUS_STEPS.map((step): [string, string] => [
      `theme-success-${step}`,
      color(success[step], primary),
    ]),
    ...STATUS_STEPS.map((step): [string, string] => [
      `theme-error-${step}`,
      color(error[step], destructive),
    ]),
    [
      "accessibility-outline",
      `2px solid ${color(colors.parsed.ring, foreground)}`,
    ],
    // The kit's own components (the sidebar's active marker) read these.
    ["kit-brand", formatOklch(primary)],
  ];

  // Payload's primary button reads its own --bg-color / --color / --hover-bg.
  const primaryForeground = colors.parsed.primaryForeground ?? background;
  const buttonRatio = contrast(primaryForeground, primary);
  const brandButton = buttonRatio >= MIN_TEXT_CONTRAST;
  if (!brandButton)
    issues.push({ check: "button-contrast", ratio: buttonRatio });
  const hover = withL(primary, primary.l + (mode === "light" ? -0.06 : 0.06));
  const button = brandButton
    ? block(
        `${MODE_SELECTOR[mode]} .btn--style-primary:not(.btn--disabled)`,
        declarations([
          ["bg-color", formatOklch(primary)],
          ["color", formatOklch(primaryForeground)],
          ["hover-bg", formatOklch(hover)],
          ["hover-color", formatOklch(primaryForeground)],
        ]),
      )
    : "";

  return {
    report: { themed: true, brandButton, issues },
    variables: declarations(pairs),
    button,
  };
}

/**
 * The shadcn tokens, for the module settings panels that still use shadcn
 * components inside the admin. Temporary: goes away when those panels are
 * rebuilt with Payload components (BUILD.md, phase 5).
 */
function shadcnBridge(colors: ModeColors): string {
  return declarations(
    COLOR_TOKENS.map((token): [string, string] => [
      token.cssVar,
      sanitize(colors.values[token.field] ?? ""),
    ]),
  );
}

/**
 * Build the admin theme: the CSS to inject and, per mode, whether the theme's
 * colors could be applied.
 *
 * A mode whose text would fall under WCAG AA (4.5:1) on the page or on raised
 * surfaces, or whose core colors can't be read, keeps Payload's own colors.
 * `adminColors: "payload"` keeps Payload's colors in both modes; fonts and
 * radius still follow the theme.
 */
export function buildAdminTheme(
  settings: (ThemeSettingsInput & { adminColors?: string | null }) | null,
  fonts: AdminFontFamilies,
): AdminTheme {
  const useSiteColors = settings?.adminColors !== "payload";
  const radius = radiusValue(settings?.radius);
  const light = modeColors(settings, "light");
  const dark = modeColors(settings, "dark");

  const outputs: Record<AdminMode, ModeOutput> = {
    light: themeMode(light, "light"),
    dark: themeMode(dark, "dark"),
  };

  const root = declarations([
    ["font-body", sanitize(fonts.sans)],
    ["font-serif", sanitize(fonts.serif)],
    ["font-mono", sanitize(fonts.mono)],
    ["style-radius-s", `max(2px, calc(${radius} - 4px))`],
    ["style-radius-m", `max(2px, calc(${radius} - 2px))`],
    ["style-radius-l", radius],
    // shadcn bridge (see shadcnBridge).
    ["font-sans", sanitize(fonts.sans)],
    ["radius", radius],
  ]);

  const parts = [block(":root", root)];
  for (const mode of ["light", "dark"] as const) {
    const output = outputs[mode];
    const variables = [
      useSiteColors ? output.variables : "",
      shadcnBridge(mode === "light" ? light : dark),
    ]
      .filter(Boolean)
      .join("\n");
    parts.push(block(MODE_SELECTOR[mode], variables));
    if (useSiteColors) parts.push(output.button);
  }

  const report = (mode: AdminMode): AdminModeReport =>
    useSiteColors
      ? outputs[mode].report
      : { themed: false, brandButton: false, issues: [] };

  return {
    css: parts.filter(Boolean).join("\n"),
    modes: { light: report("light"), dark: report("dark") },
  };
}

/** The admin theme's CSS (see `buildAdminTheme`). */
export function themeToPayloadCss(
  settings: (ThemeSettingsInput & { adminColors?: string | null }) | null,
  fonts: AdminFontFamilies,
): string {
  return buildAdminTheme(settings, fonts).css;
}
