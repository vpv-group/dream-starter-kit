import type { LinkTab } from "../family/LinkTabs";
import type { ModuleInfo } from "~/lib/admin/modules-server";

/**
 * A module's tabs: Overview, its lists, then Settings. The same row on its
 * page and on its settings, so the module reads as one place.
 */
export function moduleTabs(
  mod: Pick<ModuleInfo, "path" | "links" | "settingsPath">,
  active: "overview" | "settings" = "overview",
): LinkTab[] {
  return [
    { label: "Overview", path: mod.path, active: active === "overview" },
    ...mod.links.map((link) => ({ ...link, active: false })),
    ...(mod.settingsPath
      ? [
          {
            label: "Settings",
            path: mod.settingsPath,
            active: active === "settings",
          },
        ]
      : []),
  ];
}
