import type { ReactNode } from "react";

import { getThemeSettings } from "~/lib/payload";
import { fontVariables, resolveAdminFonts } from "~/lib/theme/fonts";
import { themeToPayloadCss } from "~/lib/theme/payload-theme";
import { ThemePreviewStyle } from "./theme/ThemePreviewStyle";

/**
 * Payload admin provider (registered as `admin.components.providers`). Wraps
 * every admin route and injects the site theme as a `<style>`: the PUBLISHED
 * `theme-settings` global, turned into Payload's own CSS variables (elevation
 * scale, text, borders, status scales, fonts, radius) by `themeToPayloadCss`.
 * The same global themes the front end, so one theme drives both.
 *
 * A draft never themes the admin. Staff can preview a draft in their own
 * session from Theme Settings → Admin; `ThemePreviewStyle` applies it.
 *
 * The font-variable wrapper (a `display: contents` box, so no layout impact)
 * makes `next/font` emit the `@font-face` rules for the admin routes.
 */
export async function ThemeStyleProvider({
  children,
}: {
  children: ReactNode;
}) {
  const settings = await getThemeSettings();
  const css = themeToPayloadCss(settings, resolveAdminFonts(settings));

  return (
    <>
      <style id="theme-admin" dangerouslySetInnerHTML={{ __html: css }} />
      <ThemePreviewStyle />
      <div className={fontVariables} style={{ display: "contents" }}>
        {children}
      </div>
    </>
  );
}
