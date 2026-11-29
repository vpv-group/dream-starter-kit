"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { CheckboxInput, Pill, useAllFormFields } from "@payloadcms/ui";
import { reduceFieldsToValues } from "payload/shared";

import type { ThemeSettingsInput } from "~/lib/theme/defaults";
import type {
  AdminMode,
  AdminModeReport,
  AdminTheme,
} from "~/lib/theme/payload-theme";
import { resolveAdminFonts } from "~/lib/theme/fonts";
import { buildAdminTheme } from "~/lib/theme/payload-theme";
import {
  readThemePreview,
  subscribeThemePreview,
  writeThemePreview,
} from "./preview-store";

import "./theme.css";

type ThemeForm = ThemeSettingsInput & { adminColors?: string | null };

/** The admin theme the form's current values (saved or not) would produce. */
function useFormAdminTheme(): AdminTheme {
  const [fields] = useAllFormFields();
  return useMemo(() => {
    const values = reduceFieldsToValues(fields, true) as ThemeForm;
    return buildAdminTheme(values, resolveAdminFonts(values));
  }, [fields]);
}

/**
 * Theme Settings → Admin → Preview in Admin. Applies the form's current
 * values to this browser tab's admin (see ./preview-store), and keeps the
 * preview in step while the form is edited.
 */
export function ThemeAdminPreview() {
  const theme = useFormAdminTheme();
  const previewing = useSyncExternalStore(
    subscribeThemePreview,
    () => readThemePreview() !== null,
    () => false,
  );

  useEffect(() => {
    if (previewing && readThemePreview() !== theme.css) {
      writeThemePreview(theme.css);
    }
  }, [previewing, theme.css]);

  return (
    <div className="kit-theme-admin">
      <CheckboxInput
        checked={previewing}
        id="theme-preview-in-admin"
        label="Preview in Admin"
        name="themePreviewInAdmin"
        onToggle={() => writeThemePreview(previewing ? null : theme.css)}
      />
      <p className="kit-theme-admin__help">
        Applies these colors and fonts to your admin in this browser tab only.
        Nobody else sees them until you publish.
      </p>
    </div>
  );
}

const MODE_LABEL: Record<AdminMode, string> = { light: "Light", dark: "Dark" };

function modeResult(report: AdminModeReport, usesSiteTheme: boolean) {
  if (!usesSiteTheme) {
    return { label: "Payload Default", style: "light-gray" as const, note: "" };
  }
  const issue = report.issues[0];
  const ratio = issue?.ratio ? ` (${issue.ratio.toFixed(1)}:1)` : "";
  if (!report.themed) {
    return {
      label: "Uses Payload's Colors",
      style: "warning" as const,
      note:
        issue?.check === "unreadable-color"
          ? "Background, Foreground, Primary and Destructive must be oklch() or hex colors."
          : `Text on the background needs a contrast of at least 4.5:1${ratio}.`,
    };
  }
  if (!report.brandButton) {
    return {
      label: "Passes",
      style: "success" as const,
      note: `Buttons keep Payload's color: Primary Foreground on Primary needs at least 4.5:1${ratio}.`,
    };
  }
  return { label: "Passes", style: "success" as const, note: "" };
}

/**
 * Theme Settings → Admin → contrast check. Shows, per mode, whether the
 * theme's colors are readable enough to color the admin. A mode that isn't
 * keeps Payload's own colors.
 */
export function ThemeContrastCheck() {
  const [fields] = useAllFormFields();
  const theme = useFormAdminTheme();
  const usesSiteTheme = fields.adminColors?.value !== "payload";

  return (
    <div className="kit-theme-admin">
      <span className="field-label">Contrast Check</span>
      {(["light", "dark"] as const).map((mode) => {
        const result = modeResult(theme.modes[mode], usesSiteTheme);
        return (
          <div className="kit-theme-admin__row" key={mode}>
            <span className="kit-theme-admin__label">{MODE_LABEL[mode]}</span>
            <Pill pillStyle={result.style} size="small">
              {result.label}
            </Pill>
            {result.note ? <span>{result.note}</span> : null}
          </div>
        );
      })}
      <p className="kit-theme-admin__help">
        If a mode fails, the admin uses Payload&apos;s colors for that mode.
        Your site and app are not affected.
      </p>
    </div>
  );
}
