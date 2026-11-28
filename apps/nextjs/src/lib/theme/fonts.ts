import {
  Geist,
  Geist_Mono,
  Instrument_Serif,
  Inter,
  JetBrains_Mono,
  Lora,
  Merriweather,
} from "next/font/google";

import type { AdminFontFamilies } from "./payload-theme";
import {
  DEFAULT_FONT_MONO,
  DEFAULT_FONT_SANS,
  DEFAULT_FONT_SERIF,
  FONT_MONO_OPTIONS,
  FONT_SANS_OPTIONS,
  FONT_SERIF_OPTIONS,
} from "./defaults";

/**
 * The curated font set, loaded once for both the front end and the Payload
 * admin. Each exposes a CSS variable; the active theme (theme-settings global)
 * selects which one `--font-sans` / `--font-serif` / `--font-mono` resolve to
 * at runtime — see `FONT_*_OPTIONS` in ./defaults.
 *
 * `next/font` loaders must be called at module scope, so they live here and
 * both layouts import this module.
 */
const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});
const merriweather = Merriweather({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-merriweather",
});
const lora = Lora({ subsets: ["latin"], variable: "--font-lora" });
// Dream's serif: italic only, and only for the customer's own words.
const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
});

/** Class names that define every font variable. Put them on a wrapping element
 *  (`<html>` on the front end) so `next/font` emits the `@font-face` rules. */
export const fontVariables = [
  geistSans.variable,
  geistMono.variable,
  instrumentSerif.variable,
  inter.variable,
  jetbrainsMono.variable,
  merriweather.variable,
  lora.variable,
].join(" ");

/** Font option value → the loaded family (`"Geist", "Geist Fallback"`). */
const LOADED: Record<string, string> = {
  geist: geistSans.style.fontFamily,
  inter: inter.style.fontFamily,
  "geist-mono": geistMono.style.fontFamily,
  "jetbrains-mono": jetbrainsMono.style.fontFamily,
  "instrument-serif": instrumentSerif.style.fontFamily,
  merriweather: merriweather.style.fontFamily,
  lora: lora.style.fontFamily,
};

const SANS_FALLBACK = "ui-sans-serif, system-ui, sans-serif";
const SERIF_FALLBACK = "ui-serif, Georgia, serif";
const MONO_FALLBACK = "ui-monospace, Menlo, monospace";

function family(
  value: string | null | undefined,
  options: { value: string; stack: string }[],
  defaultValue: string,
  fallback: string,
): string {
  const option =
    options.find((o) => o.value === value) ??
    options.find((o) => o.value === defaultValue);
  const loaded = option ? LOADED[option.value] : undefined;
  if (loaded) return `${loaded}, ${fallback}`;
  // A "system" option: its stack is already a literal family list.
  return option && !option.stack.startsWith("var(") ? option.stack : fallback;
}

/**
 * The theme's font choices as literal `font-family` values.
 *
 * The Payload admin needs literals: its font variables are declared at
 * `:root`, where a `var(--font-geist-sans)` reference can't see the variable
 * `next/font` defines on a lower element, so the indirection the front end
 * uses would resolve to nothing there.
 */
export function resolveAdminFonts(
  settings: {
    fontSans?: string | null;
    fontSerif?: string | null;
    fontMono?: string | null;
  } | null,
): AdminFontFamilies {
  return {
    sans: family(
      settings?.fontSans,
      FONT_SANS_OPTIONS,
      DEFAULT_FONT_SANS,
      SANS_FALLBACK,
    ),
    serif: family(
      settings?.fontSerif,
      FONT_SERIF_OPTIONS,
      DEFAULT_FONT_SERIF,
      SERIF_FALLBACK,
    ),
    mono: family(
      settings?.fontMono,
      FONT_MONO_OPTIONS,
      DEFAULT_FONT_MONO,
      MONO_FALLBACK,
    ),
  };
}
