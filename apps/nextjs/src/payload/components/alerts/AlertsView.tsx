import type { AdminViewServerProps } from "payload";
import { notFound } from "next/navigation";
import { DefaultTemplate } from "@payloadcms/next/templates";
import { Button, Gutter, Link, Pill, SetStepNav } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import type { AttentionSeverity } from "@acme/mod-kit/admin";

import type { Alert } from "~/lib/admin/attention";
import {
  countBySeverity,
  groupBySource,
  SEVERITIES,
  SEVERITY_LABEL,
  SEVERITY_PILL_STYLE,
} from "~/lib/admin/attention";
import { getAlerts } from "~/lib/admin/attention-server";
import { SnoozeMenu } from "./SnoozeMenu";

import "./alerts.css";

type Show = "all" | AttentionSeverity | "snoozed";
const SHOWS: Show[] = ["all", ...SEVERITIES, "snoozed"];

/**
 * /admin/alerts — everything that needs someone, from the kit and the
 * installed modules, grouped by where it came from. Filter by urgency, or
 * see what you snoozed. Staff see only the alerts they may act on.
 */
export async function AlertsView({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) {
  const { req, permissions, locale, visibleEntities } = initPageResult;
  if (!req.user) notFound();
  const adminRoute = req.payload.config.routes.admin;
  const href = (path: string) =>
    formatAdminURL({ adminRoute, path: path as `/${string}` });

  const requested = String(searchParams?.show ?? "all");
  const show: Show = SHOWS.includes(requested as Show)
    ? (requested as Show)
    : "all";

  const { active, snoozed } = await getAlerts(req);
  const counts = countBySeverity(active);
  const listed: Alert[] =
    show === "snoozed"
      ? snoozed
      : show === "all"
        ? active
        : active.filter((alert) => alert.severity === show);
  const groups = groupBySource(listed);

  const filters: { show: Show; label: string; count: number }[] = [
    { show: "all", label: "All", count: active.length },
    ...SEVERITIES
      // "Done" only while something just finished.
      .filter((severity) => severity !== "success" || counts.success > 0)
      .map((severity) => ({
        show: severity,
        label: SEVERITY_LABEL[severity],
        count: counts[severity],
      })),
    { show: "snoozed", label: "Snoozed", count: snoozed.length },
  ];

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      req={req}
      searchParams={searchParams}
      user={req.user}
      viewActions={req.payload.config.admin.components.actions}
      visibleEntities={visibleEntities}
    >
      <SetStepNav nav={[{ label: "Alerts" }]} />
      <Gutter className="kit-alerts">
        <header className="kit-alerts__header">
          <h1>Alerts</h1>
          <p>Everything that needs you, from the kit and your modules.</p>
        </header>

        <nav aria-label="Filter alerts" className="kit-alerts__filters">
          {filters.map((filter) => (
            <Link
              aria-current={filter.show === show ? "page" : undefined}
              className={
                filter.show === show
                  ? "kit-alerts__filter kit-alerts__filter--on"
                  : "kit-alerts__filter"
              }
              href={href(
                filter.show === "all"
                  ? "/alerts"
                  : `/alerts?show=${filter.show}`,
              )}
              key={filter.show}
              prefetch={false}
            >
              {filter.label}
              <span className="kit-alerts__filter-count">{filter.count}</span>
            </Link>
          ))}
        </nav>

        {groups.length === 0 ? (
          <p className="kit-alerts__empty">
            {show === "snoozed"
              ? "You haven't snoozed anything."
              : show === "all"
                ? "Nothing needs you right now."
                : `No ${SEVERITY_LABEL[show].toLowerCase()} alerts.`}
          </p>
        ) : (
          groups.map((group) => (
            <section className="kit-alerts__group" key={group.source}>
              <h2>{group.label}</h2>
              <ul className="kit-alerts__list">
                {group.alerts.map((alert) => (
                  <li className="kit-alerts__row" key={alert.key}>
                    <Pill
                      pillStyle={SEVERITY_PILL_STYLE[alert.severity]}
                      size="small"
                    >
                      {SEVERITY_LABEL[alert.severity]}
                    </Pill>
                    <div className="kit-alerts__text">
                      <strong>{alert.title}</strong>
                      {alert.description ? (
                        <span>{alert.description}</span>
                      ) : null}
                    </div>
                    <div className="kit-alerts__actions">
                      <Button
                        buttonStyle={
                          alert.severity === "critical"
                            ? "primary"
                            : "secondary"
                        }
                        el="link"
                        size="small"
                        url={href(alert.href)}
                      >
                        {alert.actionLabel}
                      </Button>
                      {alert.severity === "critical" ? null : (
                        <SnoozeMenu
                          alertKey={alert.key}
                          snoozed={show === "snoozed"}
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </Gutter>
    </DefaultTemplate>
  );
}
