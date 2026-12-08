/**
 * Staff previewing an account (kit's sidebar workspace switcher) see the portal
 * as that account's clients do, read-only: the database refuses every client
 * write (011_staff_preview.sql). Shown when a write is tried anyway.
 */
export const PREVIEW_READ_ONLY =
  "You're previewing this account. The preview is read-only.";
