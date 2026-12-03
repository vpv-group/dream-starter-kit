import "server-only";

import { modDashboardCatalog } from "~/mod/registry.data.generated";
import { hasModuleAccess } from "./access";

/**
 * Modules whose dashboard widgets the current user may not see: those whose
 * access check (manifest `access.check`) denies them — the same check the
 * menu uses (lib/mod/nav.ts), so a module hidden from the menu has no widget
 * on /a either. One call per gated module, cached per request.
 */
export async function deniedWidgetSlugs(): Promise<string[]> {
  const gated = new Map<string, string>();
  for (const w of modDashboardCatalog) {
    if (w.accessCheck) gated.set(w.slug, w.accessCheck);
  }
  const denied = await Promise.all(
    [...gated].map(async ([slug, check]) =>
      (await hasModuleAccess(check)) ? null : slug,
    ),
  );
  return denied.filter((s): s is string => s !== null);
}
