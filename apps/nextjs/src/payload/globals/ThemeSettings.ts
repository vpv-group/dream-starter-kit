import type { Field, GlobalConfig } from "payload";

import { inSection } from "@acme/mod-kit";

import {
  COLOR_TOKENS,
  DEFAULT_FONT_MONO,
  DEFAULT_FONT_SANS,
  DEFAULT_FONT_SERIF,
  DEFAULT_LETTER_SPACING,
  DEFAULT_RADIUS,
  DEFAULT_SHADOW,
  DEFAULT_SPACING,
  FONT_MONO_OPTIONS,
  FONT_SANS_OPTIONS,
  FONT_SERIF_OPTIONS,
} from "../../lib/theme/defaults";
import { isAdmin, publishedOrStaff } from "../access";
import { linkField } from "../fields/link";

const colorFields = (mode: "light" | "dark"): Field[] =>
  COLOR_TOKENS.map((token) => ({
    name: token.field,
    type: "text",
    label: token.label,
    defaultValue: token[mode],
    admin: {
      description: `--${token.cssVar} · any CSS color (oklch recommended)`,
      width: "50%",
    },
  }));

const selectFrom = (options: { value: string; label: string }[]) =>
  options.map((o) => ({ label: o.label, value: o.value }));

/**
 * The site theme — the source of runtime truth for branding, color, typography
 * and styles across the web front end AND the Payload admin. Read by
 * `<ThemeStyle />` (serialized to a `<style>` that overrides the `theme.css`
 * defaults), by `ThemeStyleProvider` (serialized to Payload's own CSS
 * variables by `themeToPayloadCss`) and by `getBranding()`.
 *
 * A standard, versioned Payload global edited natively in the admin (Edit / API
 * tabs + Versions, with drafts → publish), grouped under "Admin" beneath Site
 * Settings. Values default to the built-in theme so day one is a no-op. See
 * `apps/nextjs/src/lib/theme` and CLAUDE.md → Theming.
 */
export const ThemeSettings: GlobalConfig = {
  slug: "theme-settings",
  label: "Theme Settings",
  admin: {
    ...inSection("settings", 20),
    description:
      "Branding, colors, typography and styles for your site, your app and this admin.",
  },
  // Drafts → publish: editors stage theme changes and publish when ready. The
  // front end and the admin render the PUBLISHED version; saving a draft does
  // not change the live theme (Admin → Preview in Admin shows a draft to the
  // person editing it only). `max` caps stored version history.
  versions: { drafts: true, max: 20 },
  // Public read of the PUBLISHED theme (anonymous visitors need it to render);
  // admins see drafts. Update + version history are staff-only.
  access: { read: publishedOrStaff, update: isAdmin, readVersions: isAdmin },
  fields: [
    {
      // When the live theme was published, and by whom (W25).
      name: "lastPublished",
      type: "ui",
      admin: {
        position: "sidebar",
        components: {
          Field: "~/payload/components/theme/LastPublished#LastPublished",
        },
      },
    },
    {
      type: "tabs",
      tabs: [
        {
          label: "Branding",
          fields: [
            {
              name: "appName",
              type: "text",
              maxLength: 100,
              admin: {
                description:
                  "Display name shown in the app shell and tab title.",
              },
            },
            linkField("brandLink", {
              label: "Brand link",
              description: "Where the header logo/wordmark links to.",
            }),
            {
              name: "appIcon",
              type: "upload",
              relationTo: "media",
              admin: {
                description:
                  "Square icon — used as the favicon (512×512 ideal).",
              },
            },
            {
              name: "logoLight",
              type: "upload",
              relationTo: "media",
              admin: { description: "Logo shown on light backgrounds." },
            },
            {
              name: "logoDark",
              type: "upload",
              relationTo: "media",
              admin: { description: "Logo shown on dark backgrounds." },
            },
          ],
        },
        {
          label: "Light",
          fields: [
            {
              name: "colorsLight",
              type: "group",
              label: false,
              fields: colorFields("light"),
            },
          ],
        },
        {
          label: "Dark",
          fields: [
            {
              name: "colorsDark",
              type: "group",
              label: false,
              fields: colorFields("dark"),
            },
          ],
        },
        {
          label: "Typography",
          fields: [
            {
              name: "fontSans",
              type: "select",
              defaultValue: DEFAULT_FONT_SANS,
              options: selectFrom(FONT_SANS_OPTIONS),
              admin: { description: "Body / UI font (--font-sans)" },
            },
            {
              name: "fontSerif",
              type: "select",
              defaultValue: DEFAULT_FONT_SERIF,
              options: selectFrom(FONT_SERIF_OPTIONS),
              admin: { description: "Serif font (--font-serif)" },
            },
            {
              name: "fontMono",
              type: "select",
              defaultValue: DEFAULT_FONT_MONO,
              options: selectFrom(FONT_MONO_OPTIONS),
              admin: { description: "Monospace font (--font-mono)" },
            },
            {
              name: "letterSpacing",
              type: "text",
              defaultValue: DEFAULT_LETTER_SPACING,
              admin: {
                description:
                  "Base letter spacing, e.g. 0rem (--tracking-normal)",
              },
            },
          ],
        },
        {
          label: "Other",
          fields: [
            {
              name: "radius",
              type: "text",
              defaultValue: DEFAULT_RADIUS,
              admin: {
                description: "Base border radius, e.g. 0.75rem (--radius)",
              },
            },
            {
              name: "spacing",
              type: "text",
              defaultValue: DEFAULT_SPACING,
              admin: {
                description: "Base spacing unit, e.g. 0.25rem (--spacing)",
              },
            },
            {
              name: "shadow",
              type: "group",
              label: "Shadow",
              admin: { description: "Drives the --shadow-* scale." },
              fields: [
                {
                  type: "row",
                  fields: [
                    {
                      name: "color",
                      type: "text",
                      defaultValue: DEFAULT_SHADOW.color,
                      admin: { width: "50%" },
                    },
                    {
                      name: "opacity",
                      type: "number",
                      defaultValue: DEFAULT_SHADOW.opacity,
                      admin: { width: "50%" },
                    },
                  ],
                },
                {
                  type: "row",
                  fields: [
                    {
                      name: "blurRadius",
                      type: "number",
                      defaultValue: DEFAULT_SHADOW.blurRadius,
                      admin: { width: "25%" },
                    },
                    {
                      name: "spread",
                      type: "number",
                      defaultValue: DEFAULT_SHADOW.spread,
                      admin: { width: "25%" },
                    },
                    {
                      name: "offsetX",
                      type: "number",
                      defaultValue: DEFAULT_SHADOW.offsetX,
                      admin: { width: "25%" },
                    },
                    {
                      name: "offsetY",
                      type: "number",
                      defaultValue: DEFAULT_SHADOW.offsetY,
                      admin: { width: "25%" },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: "Admin",
          description:
            "How this theme colors the admin. Fonts always follow the theme.",
          fields: [
            {
              name: "adminColors",
              type: "select",
              label: "Admin Colors",
              defaultValue: "site",
              required: true,
              options: [
                { label: "Use Site Theme", value: "site" },
                { label: "Payload Default", value: "payload" },
              ],
              admin: {
                isClearable: false,
                description:
                  "Use Site Theme colors the admin with this theme. Payload Default keeps Payload's gray.",
              },
            },
            {
              name: "adminPreview",
              type: "ui",
              admin: {
                components: {
                  Field:
                    "~/payload/components/theme/ThemeAdminFields#ThemeAdminPreview",
                },
              },
            },
            {
              name: "adminContrast",
              type: "ui",
              admin: {
                components: {
                  Field:
                    "~/payload/components/theme/ThemeAdminFields#ThemeContrastCheck",
                },
              },
            },
          ],
        },
      ],
    },
  ],
};
