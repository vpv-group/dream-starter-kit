"use client";

import { useSyncExternalStore } from "react";
import { Banner, Button } from "@payloadcms/ui";

import {
  readThemePreview,
  subscribeThemePreview,
  writeThemePreview,
} from "./preview-store";

import "./theme.css";

/**
 * The bar across the top of the admin while a draft theme is being previewed
 * (registered in `admin.components.header`).
 */
export function ThemePreviewBar() {
  const previewing = useSyncExternalStore(
    subscribeThemePreview,
    () => readThemePreview() !== null,
    () => false,
  );
  if (!previewing) return null;
  return (
    <Banner className="kit-theme-preview-bar" type="default">
      <div className="kit-theme-preview-bar__content">
        <span>Previewing draft theme. Only you can see it.</span>
        <Button
          buttonStyle="secondary"
          margin={false}
          onClick={() => writeThemePreview(null)}
          size="small"
        >
          Stop Preview
        </Button>
      </div>
    </Banner>
  );
}
