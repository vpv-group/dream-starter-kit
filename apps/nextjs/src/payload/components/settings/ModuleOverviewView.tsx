import type { AdminViewServerProps } from "payload";
import { notFound, redirect } from "next/navigation";
import { Banner, Button, Link, Pill } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import type { HomeStat } from "@acme/mod-kit/admin";

import { moduleSettingsPath, namesList } from "~/lib/admin/modules";
import { getModulesInfo } from "~/lib/admin/modules-server";
import { NAV_PINS_PREFERENCE_KEY } from "~/lib/admin/nav-model";
import {
  getAdminPreference,
  isAdminUser,
  withTimeout,
} from "~/lib/admin/provider-utils";
import { modHomeStats } from "~/mod/registry.admin-server.generated";
import { modHomeWidgets } from "~/mod/registry.payload.generated";
import { LinkTabs } from "../family/LinkTabs";
import { StatTile } from "../home/Widget";
import { moduleTabs } from "./module-tabs";
import { PinModuleButton } from "./PinModuleButton";
import { SettingsShell } from "./SettingsShell";

/**
 * /admin/modules/<slug> — a module's page: what it is, whether it's on,
 * what it needs from you, its numbers, and links to its lists and settings.
 * The kit draws all of it from what the module already declares (manifest,
 * `./admin-server` alerts and Home tiles), so every module's page reads the
 * same. `/admin/modules/<slug>/settings` goes to its settings. A module with
 * a sidebar group of its own can be pinned from here. Admins only.
 */
export async function ModuleOverviewView(view: AdminViewServerProps) {
  const { req } = view.initPageResult;
  if (!isAdminUser(req.user)) notFound();
  const segments = (view.params?.segments ?? []) as string[];
  const slug = segments[1];
  if (!slug) notFound();
  if (segments[2] === "settings") {
    redirect(
      formatAdminURL({
        adminRoute: req.payload.config.routes.admin,
        path: moduleSettingsPath(slug) as `/${string}`,
      }),
    );
  }

  const [modules, storedPins] = await Promise.all([
    getModulesInfo(req),
    getAdminPreference<{ pinned?: string[] }>(
      req,
      NAV_PINS_PREFERENCE_KEY,
    ).catch(() => null),
  ]);
  const pins = storedPins?.pinned ?? [];
  const mod = modules.find((m) => m.slug === slug);
  if (!mod) notFound();
  const adminRoute = req.payload.config.routes.admin;
  const href = (path: string) =>
    formatAdminURL({ adminRoute, path: path as `/${string}` });
  const connectors = modules.filter((m) =>
    m.parents.some((p) => p.slug === slug),
  );

  // Its Home tiles, shown here too (to admins, whatever their audience).
  const tiles = modHomeWidgets.filter(
    (w) => w.module === slug && w.kind === "stat",
  );
  const statsProvider = modHomeStats[slug];
  const stats: Record<string, HomeStat> =
    tiles.length > 0 && statsProvider && mod.enabled
      ? await withTimeout(
          statsProvider({ req }),
          `[admin-modules] ${slug}`,
          3_000,
        ).catch(() => ({}))
      : {};

  return (
    <SettingsShell
      actions={
        <>
          {mod.hasNavGroup && mod.enabled ? (
            <PinModuleButton pinned={pins.includes(slug)} slug={slug} />
          ) : null}
          {mod.settingsPath ? (
            <Button
              buttonStyle="secondary"
              el="link"
              size="medium"
              url={href(mod.settingsPath)}
            >
              Settings
            </Button>
          ) : null}
        </>
      }
      crumbs={[
        { label: "Modules", path: "/collections/kit-modules" },
        { label: mod.name },
      ]}
      description={
        mod.parents.length > 0
          ? `A connector for ${namesList(mod.parents.map((p) => p.name))}.`
          : undefined
      }
      title={mod.name}
      titleAside={
        <>
          <Pill pillStyle="light-gray" size="small">
            v{mod.version}
          </Pill>
          <Pill pillStyle={mod.enabled ? "success" : "warning"} size="small">
            {mod.enabled ? "Enabled" : "Disabled"}
          </Pill>
          {mod.system ? (
            <Pill pillStyle="light" size="small">
              System
            </Pill>
          ) : null}
        </>
      }
      view={view}
    >
      <LinkTabs label={`${mod.name} pages`} tabs={moduleTabs(mod)} />

      <div className="kit-module">
        {!mod.enabled ? (
          <Banner type="default">
            {mod.name} is disabled: its pages, menu items and API are off.
            Nothing was deleted. Turn it back on in its settings.
          </Banner>
        ) : null}
        {mod.alerts.map((alert) => (
          <Banner
            className="kit-module__alert"
            key={alert.key}
            type={
              alert.severity === "critical"
                ? "error"
                : alert.severity === "success"
                  ? "success"
                  : "default"
            }
          >
            <span>
              <strong>{alert.title}</strong>
              {alert.description ? ` ${alert.description}` : ""}
            </span>
            <Button
              buttonStyle="secondary"
              el="link"
              size="small"
              url={href(alert.href)}
            >
              {alert.actionLabel}
            </Button>
          </Banner>
        ))}

        {tiles.some((tile) => stats[tile.id]) ? (
          <div className="kit-module__tiles">
            {tiles.map((tile) => {
              const stat = stats[tile.id];
              return stat ? (
                <StatTile
                  href={stat.href ? href(stat.href) : undefined}
                  key={tile.slug}
                  label={tile.label}
                  note={stat.note}
                  value={stat.value}
                />
              ) : null;
            })}
          </div>
        ) : null}

        {mod.links.length > 0 ||
        connectors.length > 0 ||
        mod.parents.length > 0 ? (
          <section className="kit-module__links">
            <h2>Quick Links</h2>
            <ul>
              {mod.links.map((link) => (
                <li key={link.path}>
                  <Link href={href(link.path)} prefetch={false}>
                    {link.label}
                  </Link>
                </li>
              ))}
              {connectors.map((connector) => (
                <li key={connector.slug}>
                  <Link href={href(connector.path)} prefetch={false}>
                    {connector.name}
                  </Link>
                </li>
              ))}
              {mod.parents.map((parent) => (
                <li key={parent.slug}>
                  <Link href={href(`/modules/${parent.slug}`)} prefetch={false}>
                    {parent.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </SettingsShell>
  );
}
