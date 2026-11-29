import type { AdminViewServerProps } from "payload";
import { notFound } from "next/navigation";
import { formatAdminURL } from "payload/shared";

import { getAlerts } from "~/lib/admin/attention-server";
import {
  alertsLabel,
  CONNECTION_LABEL,
  CONNECTION_PILL_STYLE,
} from "~/lib/admin/modules";
import { getConnections, getModulesInfo } from "~/lib/admin/modules-server";
import { isAdminUser } from "~/lib/admin/provider-utils";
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

  const [modules, { active }] = await Promise.all([
    getModulesInfo(req),
    getAlerts(req),
  ]);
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
          line="Colors, type and the admin"
          title="Theme Settings"
        />
        <SettingsCard
          href={href("/globals/image-generation-settings")}
          line="Image generation"
          title="AI Settings"
        />
        <SettingsCard
          href={href("/globals/community-settings")}
          line="Comment approval"
          title="Community"
        />
      </CardGroup>

      <CardGroup title="Sign-In">
        <SettingsCard
          href={href("/globals/authentication-settings")}
          line="Which sign-in methods your site offers"
          title="Authentication"
        />
        <SettingsCard
          href={href("/globals/profile-fields")}
          line="Extra fields on member profiles"
          title="Profile Fields"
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
                  href={href("/connections")}
                  key={connector.slug}
                  line={
                    connector.parent
                      ? `Used by ${connector.parent.name}`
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
          line="Your free site license"
          title="Site License"
        />
      </CardGroup>
    </SettingsShell>
  );
}
