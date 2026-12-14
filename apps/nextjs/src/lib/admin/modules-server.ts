import "server-only";

import type { PayloadRequest } from "payload";

import type { ConnectionState } from "@acme/mod-kit/admin";

import type { Alert } from "./attention";
import { disabledModuleSlugs } from "~/lib/mod/enabled";
import { modConnections } from "~/mod/registry.admin-server.generated";
import { modInstalled } from "~/mod/registry.data.generated";
import {
  modAdminNav,
  modAdminSettings,
} from "~/mod/registry.payload.generated";
import { getAlerts } from "./attention-server";
import {
  connectorLabel,
  hasOwnSettings,
  modulePath,
  moduleSettingsPath,
} from "./modules";
import { withTimeout } from "./provider-utils";

/**
 * Installed modules and connectors as /admin describes them: All Settings,
 * Connections and each module's page read this. Admins only (the views
 * check).
 */
export interface ModuleInfo {
  slug: string;
  /** Its name; a connector's reads "<Service> Connector". */
  name: string;
  version: string;
  /** The app shell depends on it. */
  system: boolean;
  enabled: boolean;
  /** A connector plugs into other modules (its parents). */
  kind: "module" | "connector";
  /** The first module a connector plugs into (null for a module). */
  parent: { slug: string; name: string } | null;
  /** Every installed module a connector plugs into (empty for a module). */
  parents: { slug: string; name: string }[];
  /** Where its settings are: its own page, or its parent's for a connector. */
  settingsPath: string | null;
  /** Its page in /admin. */
  path: string;
  /** Its lists in /admin (its collections with a link of their own). */
  links: { label: string; path: string }[];
  /** What it reports as needing someone. */
  alerts: Alert[];
  /** It has a sidebar group of its own (in the Modules zone), so it can be pinned. */
  hasNavGroup: boolean;
}

export async function getModulesInfo(
  req: PayloadRequest,
): Promise<ModuleInfo[]> {
  const [disabled, { active }] = await Promise.all([
    disabledModuleSlugs().then((slugs) => new Set(slugs)),
    getAlerts(req).catch(() => ({ active: [] as Alert[] })),
  ]);
  const nav = new Map(modAdminNav.map((m) => [m.slug, m]));
  const names = new Map(modInstalled.map((m) => [m.slug, m.name]));

  return modInstalled.map((installed) => {
    const entry = nav.get(installed.slug);
    const isConnector =
      (entry?.kind ?? installed.kind ?? "module") === "connector";
    const parents = (entry?.connectorFor ?? []).map((slug) => ({
      slug,
      name: names.get(slug) ?? slug,
    }));
    const parentSlug = parents[0]?.slug ?? null;
    // A Payload settings global, or a settings panel of its own (also a
    // connector none of whose targets is installed).
    const ownSettings = hasOwnSettings(
      { slug: installed.slug, hasSettings: entry?.hasSettings ?? false },
      modAdminSettings,
    );
    return {
      slug: installed.slug,
      name: isConnector ? connectorLabel(installed.name) : installed.name,
      version: installed.version,
      system: installed.system,
      enabled: !disabled.has(installed.slug),
      kind: isConnector ? "connector" : "module",
      parent: parents[0] ?? null,
      parents,
      // A connector's settings are a tab on its (first) parent's page.
      settingsPath: parentSlug
        ? moduleSettingsPath(parentSlug)
        : ownSettings
          ? moduleSettingsPath(installed.slug)
          : null,
      path: modulePath(installed.slug),
      links: req.payload.config.collections
        .filter(
          (collection) =>
            (collection.admin.custom as { modSlug?: string } | undefined)
              ?.modSlug === installed.slug && collection.admin.group !== false,
        )
        .map((collection) => ({
          label:
            typeof collection.labels.plural === "string"
              ? collection.labels.plural
              : collection.slug,
          path: `/collections/${collection.slug}`,
        })),
      alerts: active.filter((alert) => alert.source === installed.slug),
      hasNavGroup: req.payload.config.collections.some((collection) => {
        const custom = collection.admin.custom as
          { modSlug?: string; navModule?: string } | undefined;
        return (
          custom?.navModule === installed.slug &&
          collection.admin.group !== false
        );
      }),
    };
  });
}

/** Each enabled connector's state; one that doesn't report has none. */
export async function getConnections(
  req: PayloadRequest,
  modules: ModuleInfo[],
): Promise<Map<string, ConnectionState>> {
  const reporting = modules.filter(
    (m) => m.kind === "connector" && m.enabled && modConnections[m.slug],
  );
  const settled = await Promise.allSettled(
    reporting.map((m) => {
      const provider = modConnections[m.slug];
      if (!provider) throw new Error("no provider");
      return withTimeout(
        provider({ req }),
        `[admin-connections] ${m.slug}`,
        3_000,
      );
    }),
  );
  const states = new Map<string, ConnectionState>();
  settled.forEach((result, index) => {
    const slug = reporting[index]?.slug;
    if (!slug) return;
    if (result.status === "fulfilled") states.set(slug, result.value);
    else {
      req.payload.logger.warn(
        `[admin-connections] ${slug}: ${String(result.reason)}`,
      );
    }
  });
  return states;
}
