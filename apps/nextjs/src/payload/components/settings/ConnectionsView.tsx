import type { AdminViewServerProps } from "payload";
import { notFound } from "next/navigation";
import { Button, Pill } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import {
  CONNECTION_LABEL,
  CONNECTION_PILL_STYLE,
  namesList,
} from "~/lib/admin/modules";
import { getConnections, getModulesInfo } from "~/lib/admin/modules-server";
import { isAdminUser } from "~/lib/admin/provider-utils";
import { SettingsShell } from "./SettingsShell";

/**
 * /admin/connections — the services your modules connect to: each installed
 * connector, whether it's connected (when it reports that), the module that
 * uses it, and a button to its settings. Connectors have no sidebar link;
 * this page and their parent module's settings are where they live. Admins
 * only.
 */
export async function ConnectionsView(view: AdminViewServerProps) {
  const { req } = view.initPageResult;
  if (!isAdminUser(req.user)) notFound();
  const adminRoute = req.payload.config.routes.admin;

  const modules = await getModulesInfo(req);
  const connectors = modules.filter((m) => m.kind === "connector");
  const connections = await getConnections(req, modules);

  return (
    <SettingsShell
      crumbs={[
        { label: "All Settings", path: "/settings" },
        { label: "Connections" },
      ]}
      description="Services your modules connect to."
      title="Connections"
      view={view}
    >
      {connectors.length === 0 ? (
        <p className="kit-settings__empty">
          No connectors are installed. A module that connects to an outside
          service brings its connector with it.
        </p>
      ) : (
        <ul className="kit-connections">
          {connectors.map((connector) => {
            const state = connections.get(connector.slug);
            const service =
              state?.service ?? connector.name.replace(/ Connector$/, "");
            return (
              <li className="card kit-connection" key={connector.slug}>
                <div className="kit-connection__main">
                  <div className="kit-connection__title">
                    <h2>{connector.name}</h2>
                    {!connector.enabled ? (
                      <Pill pillStyle="warning" size="small">
                        Disabled
                      </Pill>
                    ) : state ? (
                      <Pill
                        pillStyle={CONNECTION_PILL_STYLE[state.status]}
                        size="small"
                      >
                        {CONNECTION_LABEL[state.status]}
                      </Pill>
                    ) : null}
                  </div>
                  <p>Connects to: {service}</p>
                  <p className="kit-connection__detail">
                    {state?.detail ??
                      (connector.parents.length > 0
                        ? `Used by ${namesList(connector.parents.map((p) => p.name))}.`
                        : "")}
                  </p>
                </div>
                {connector.settingsPath ? (
                  <Button
                    buttonStyle={
                      state && state.status !== "connected"
                        ? "primary"
                        : "secondary"
                    }
                    el="link"
                    size="small"
                    url={formatAdminURL({
                      adminRoute,
                      path: connector.settingsPath as `/${string}`,
                    })}
                  >
                    {!state || state.status === "connected"
                      ? "Open Settings"
                      : state.status === "error"
                        ? "Fix"
                        : "Connect"}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </SettingsShell>
  );
}
