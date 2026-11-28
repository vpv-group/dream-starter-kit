"use client";

import { modAdminComponents } from "~/mod/registry.admin.generated";

import "./modules/panel.css";

/**
 * Renders a module's own settings component (manifest
 * admin.settingsComponent → its `./admin` AdminSettings) on the module's page
 * in /admin. One static wrapper keeps Payload's import map unchanged when
 * modules are installed or removed; `pnpm mod sync` regenerates the registry.
 *
 * It also loads the panel classes those components are built from
 * (modules/panel.css), so a module ships no CSS into the admin.
 */
export function ModuleAdminSettings({ slug }: { slug: string }) {
  const Settings = modAdminComponents[slug];
  if (!Settings) return null;
  return (
    <div className="kit-module-admin">
      <Settings />
    </div>
  );
}
