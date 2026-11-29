"use client";

import { useSyncExternalStore } from "react";

import { readThemePreview, subscribeThemePreview } from "./preview-store";

/**
 * Applies the draft theme a staff member is previewing (see ./preview-store).
 * It renders after the published theme's `<style>`, so its rules win.
 */
export function ThemePreviewStyle() {
  const css = useSyncExternalStore(
    subscribeThemePreview,
    readThemePreview,
    () => null,
  );
  if (!css) return null;
  return (
    <style id="theme-admin-preview" dangerouslySetInnerHTML={{ __html: css }} />
  );
}
