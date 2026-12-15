import type { AdminViewServerProps } from "payload";
import { notFound } from "next/navigation";
import { formatAdminURL } from "payload/shared";

import type { CardStatus } from "~/lib/admin/settings-status";
import { getAlerts } from "~/lib/admin/attention-server";
import { connectorCardId } from "~/lib/admin/connections/catalog";
import {
  alertsLabel,
  CONNECTION_LABEL,
  CONNECTION_PILL_STYLE,
  namesList,
} from "~/lib/admin/modules";
import { getConnections, getModulesInfo } from "~/lib/admin/modules-server";
import { isAdminUser } from "~/lib/admin/provider-utils";
import {
  aiStatus,
  authStatus,
  communityStatus,
  licenseStatus,
  profileFieldsStatus,
  themeStatus,
} from "~/lib/admin/settings-status";
import { CardGroup, SettingsCard, SettingsShell } from "./SettingsShell";

/**
 * /admin/settings — All Settings: every place that configures the site, on
 * one page. The kit's settings, then connections, modules and the system
 * pages, each with its state where there is one. Admins only.
 */
export async function AllSettingsView(view: AdminViewServerProps) {
  const { req } = view.initPageResult;
  if (!isAdminUser(req.user)) notFound();
  const adminRoute = req.payload.config.routes.admin;
  const href = (path: string) =>
    formatAdminURL({ adminRoute, path: path as `/${string}` });

  // Each global as this admin sees it; a page that can't be read just
  // shows no status.
  const read = <T,>(slug: string) =>
    req.payload
      .findGlobal({ slug: slug as never, depth: 0, overrideAccess: false, req })
      .then((doc) => doc as T)
      .catch(() => null);
  const latestTheme = req.payload
    .findGlobalVersions({
      slug: "theme-settings",
      sort: "-updatedAt",
      limit: 1,
      depth: 0,
      overrideAccess: false,
      req,
    })
    .then((res) => {
      const doc = res.docs[0] as
        { version?: { _status?: string | null } } | undefined;
      return doc?.version?._status ?? null;
    })
    .catch(() => null);
  const publishedTheme = req.payload
    .findGlobalVersions({
      slug: "theme-settings",
      where: { "version._status": { equals: "published" } },
      sort: "-updatedAt",
      limit: 1,
      depth: 0,
      overrideAccess: false,
      req,
    })
    .then((res) => res.docs[0]?.updatedAt ?? null)
    .catch(() => null);

  const [modules, { active }, auth, ai, community, profile, license, theme] =
    await Promise.all([
      getModulesInfo(req),
      getAlerts(req),
      read<Parameters<typeof authStatus>[0]>("authentication-settings"),
      read<Parameters<typeof aiStatus>[0]>("image-generation-settings"),
      read<Parameters<typeof communityStatus>[0]>("community-settings"),
      read<Parameters<typeof profileFieldsStatus>[0]>("profile-fields"),
      read<Parameters<typeof licenseStatus>[0]>("dream-site"),
      Promise.all([latestTheme, publishedTheme]).then(([latest, at]) =>
        themeStatus(latest, at),
      ),
    ]);
  const card = (status: CardStatus) => ({
    line: status.line,
    pills: status.pill ? [status.pill] : [],
  });
  const connections = await getConnections(req, modules);
  const coreAlert = (id: string) =>
    active.find((alert) => alert.key === `core:${id}`);
  const updates = coreAlert("updates");
  const failedJobs = coreAlert("jobs-failed");

  return (
    <SettingsShell
      crumbs={[{ label: "All Settings" }]}
      description="Everything that configures your site and app."
      title="All Settings"
      view={view}
    >
      <CardGroup title="Site">
        <SettingsCard
          href={href("/globals/site-settings")}
          line="Name, domains and contact"
          title="Site Settings"
        />
        <SettingsCard
          href={href("/globals/theme-settings")}
          {...card(theme)}
          title="Theme Settings"
        />
        <SettingsCard
          href={href("/globals/image-generation-settings")}
          {...card(aiStatus(ai))}
          title="AI Settings"
        />
        <SettingsCard
          href={href("/globals/community-settings")}
          {...card(communityStatus(community))}
          title="Community"
        />
      </CardGroup>

      <CardGroup title="Sign-In">
        <SettingsCard
          href={href("/globals/authentication-settings")}
          {...card(authStatus(auth))}
          title="Authentication"
        />
        <SettingsCard
          href={href("/globals/profile-fields")}
          {...card(profileFieldsStatus(profile))}
          title="Profile Fields"
        />
        <SettingsCard
          href={href("/roles-permissions")}
          line="Owner, Admin, Editor, Author, Partner and your own roles"
          title="Roles & Permissions"
        />
      </CardGroup>

      {modules.some((m) => m.kind === "connector") ? (
        <CardGroup title="Connections">
          {modules
            .filter((m) => m.kind === "connector")
            .map((connector) => {
              const state = connections.get(connector.slug);
              return (
                <SettingsCard
                  href={href(`/connections#${connectorCardId(connector.slug)}`)}
                  key={connector.slug}
                  line={
                    connector.parents.length > 0
                      ? `Used by ${namesList(connector.parents.map((p) => p.name))}`
                      : undefined
                  }
                  pills={
                    !connector.enabled
                      ? [{ label: "Disabled", style: "warning" }]
                      : state
                        ? [
                            {
                              label: CONNECTION_LABEL[state.status],
                              style: CONNECTION_PILL_STYLE[state.status],
                            },
                          ]
                        : []
                  }
                  title={connector.name}
                />
              );
            })}
        </CardGroup>
      ) : null}

      <CardGroup title="Modules">
        {modules
          .filter((m) => m.kind === "module")
          .map((mod) => {
            const alerts = alertsLabel(mod.alerts.length);
            return (
              <SettingsCard
                href={href(mod.path)}
                key={mod.slug}
                line={`Version ${mod.version}`}
                pills={[
                  ...(mod.enabled
                    ? []
                    : [{ label: "Disabled", style: "warning" as const }]),
                  ...(alerts
                    ? [{ label: alerts, style: "warning" as const }]
                    : []),
                ]}
                title={mod.name}
              />
            );
          })}
        <SettingsCard
          href={href("/collections/kit-modules")}
          line="Browse the catalog and add one"
          title="Install Module"
        />
      </CardGroup>

      <CardGroup title="System">
        <SettingsCard
          href={href("/updates")}
          line="The starter kit and your modules"
          pills={
            updates?.count
              ? [{ label: `${updates.count} available`, style: "warning" }]
              : []
          }
          title="Updates"
        />
        <SettingsCard
          href={href("/collections/payload-jobs")}
          line="Scheduled and queued work"
          pills={
            failedJobs?.count
              ? [{ label: `${failedJobs.count} failed`, style: "error" }]
              : []
          }
          title="Background Jobs"
        />
        <SettingsCard
          href={href("/globals/dream-site")}
          {...card(licenseStatus(license))}
          title="Site License"
        />
      </CardGroup>
    </SettingsShell>
  );
}
