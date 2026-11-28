/**
 * The draft-theme preview for the current browser tab (Theme Settings →
 * Admin → Preview in Admin). The previewed CSS lives in `sessionStorage`, so
 * it follows the person around the admin in this tab only, and is gone when
 * the tab closes. Nobody else sees it, and nothing is saved.
 */
const KEY = "kit:theme-preview";
const EVENT = "kit:theme-preview";

export function readThemePreview(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Set (or, with `null`, clear) the previewed CSS and tell every subscriber. */
export function writeThemePreview(css: string | null): void {
  try {
    if (css === null) window.sessionStorage.removeItem(KEY);
    else window.sessionStorage.setItem(KEY, css);
  } catch {
    // Storage blocked: the preview just doesn't stick between pages.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeThemePreview(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}
