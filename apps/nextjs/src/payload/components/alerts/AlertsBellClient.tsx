"use client";

import { Link, Pill, Popup, useConfig } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import type { AttentionSeverity } from "@acme/mod-kit/admin";

import { SEVERITY_LABEL, SEVERITY_PILL_STYLE } from "~/lib/admin/attention";

import "./alerts.css";

interface BellAlert {
  key: string;
  severity: AttentionSeverity;
  title: string;
  href: string;
  actionLabel: string;
}

export function AlertsBellClient({
  alerts,
  count,
  total,
}: {
  alerts: BellAlert[];
  /** Critical and warning alerts: the number on the button. */
  count: number;
  /** Every alert, for "View All Alerts". */
  total: number;
}) {
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const href = (path: string) =>
    formatAdminURL({ adminRoute, path: path as `/${string}` });

  return (
    <Popup
      button={
        <span className="kit-alerts-bell">
          <span className="kit-alerts-bell__label">Alerts</span>
          {count > 0 ? (
            <Pill
              aria-label={`${count} need attention`}
              pillStyle="error"
              size="small"
            >
              {count > 99 ? "99+" : count}
            </Pill>
          ) : null}
        </span>
      }
      buttonType="custom"
      className="kit-alerts-bell__popup"
      horizontalAlign="right"
      id="admin-alerts"
      size="large"
      verticalAlign="bottom"
    >
      <div className="kit-alerts-menu">
        <h2 className="kit-alerts-menu__title">Alerts</h2>
        {alerts.length === 0 ? (
          <p className="kit-alerts-menu__empty">Nothing needs you right now.</p>
        ) : (
          <ul className="kit-alerts-menu__list">
            {alerts.map((alert) => (
              <li className="kit-alerts-menu__row" key={alert.key}>
                <Pill
                  pillStyle={SEVERITY_PILL_STYLE[alert.severity]}
                  size="small"
                >
                  {SEVERITY_LABEL[alert.severity]}
                </Pill>
                <span className="kit-alerts-menu__text">{alert.title}</span>
                <Link href={href(alert.href)} prefetch={false}>
                  {alert.actionLabel}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link
          className="kit-alerts-menu__all"
          href={href("/alerts")}
          prefetch={false}
        >
          {total > alerts.length
            ? `View All Alerts (${total})`
            : "View All Alerts"}
        </Link>
      </div>
    </Popup>
  );
}
