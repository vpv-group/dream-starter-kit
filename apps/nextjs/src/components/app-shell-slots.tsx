"use client";

import { ModSlot } from "@acme/mod-kit/react";

/**
 * Web slots in the signed-in app shell (docs/MODULES.md → Slots). A module
 * fills one with `slots: { web: { "app.header": "<Export>" } }`; each slot
 * takes one module, and renders nothing when no enabled module fills it.
 * Neither passes props: a module reads what it needs with its own hooks
 * (`useSession`, `useCurrentWorkspace`, …).
 */

/** Full-width strip above the header, for a status banner (with its own action). */
export function AppBannerSlot() {
  return <ModSlot name="app.banner" />;
}

/** Compact controls on the header's right, before the kit's own buttons. */
export function AppHeaderSlot() {
  return <ModSlot name="app.header" />;
}
