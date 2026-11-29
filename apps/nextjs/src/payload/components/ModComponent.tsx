"use client";

import { modAdminParts } from "~/mod/registry.admin.generated";

import "./modules/panel.css";

/**
 * Renders one of a module's own admin components (manifest
 * admin.components → its `./admin` `adminComponents`), placed by the
 * module's collection with `modAdminComponent(slug, name)` from
 * `@acme/mod-kit/payload`. Payload's props for that slot are passed on.
 *
 * One static path keeps Payload's import map unchanged when modules are
 * installed or removed; `pnpm mod sync` regenerates the registry. A module
 * that is gone (or a name it no longer exports) renders nothing.
 */
export function ModComponent({
  module,
  name,
  ...props
}: {
  module: string;
  name: string;
} & Record<string, unknown>) {
  const Part = modAdminParts[module]?.[name];
  if (!Part) return null;
  return <Part {...props} />;
}
