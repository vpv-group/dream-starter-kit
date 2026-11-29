import type { WidgetServerProps } from "payload";
import { Banner, Button, Link, Pill } from "@payloadcms/ui";

import type { Alert } from "~/lib/admin/attention";
import { homeAttention, SEVERITY_PILL_STYLE } from "~/lib/admin/attention";
import { getAlerts } from "~/lib/admin/attention-server";
import { adminHref, WidgetEmpty, WidgetFrame } from "./Widget";

/**
 * Home → Needs Attention: what is broken or waiting, from the kit and the
 * installed modules (lib/admin/attention-server.ts). The most urgent few as
 * banners with one button each, the rest as short task links with a count.
 */
export async function AttentionWidget({ req }: WidgetServerProps) {
  const adminRoute = req.payload.config.routes.admin;
  const { active } = await getAlerts(req);
  const { banners, pills, total } = homeAttention(active);
  const href = (alert: Alert) => adminHref(adminRoute, alert.href);

  return (
    <WidgetFrame
      aside={
        total > 0 ? (
          <Link href={adminHref(adminRoute, "/alerts")} prefetch={false}>
            View All Alerts ({total})
          </Link>
        ) : null
      }
      className="kit-attention"
      title="Needs Attention"
    >
      {total === 0 ? (
        <WidgetEmpty>Nothing needs you right now.</WidgetEmpty>
      ) : (
        <>
          {banners.map((alert) => (
            <Banner
              className="kit-attention__banner"
              key={alert.key}
              type={
                alert.severity === "critical"
                  ? "error"
                  : alert.severity === "success"
                    ? "success"
                    : "default"
              }
            >
              <span className="kit-attention__text">
                <strong>{alert.title}</strong>
                {alert.description ? <span>{alert.description}</span> : null}
              </span>
              <Button
                buttonStyle="secondary"
                el="link"
                size="small"
                url={href(alert)}
              >
                {alert.actionLabel}
              </Button>
            </Banner>
          ))}
          {pills.length > 0 ? (
            <ul className="kit-attention__tasks">
              {pills.map((alert) => (
                <li key={alert.key}>
                  <Link
                    className="kit-attention__task"
                    href={href(alert)}
                    prefetch={false}
                    title={alert.title}
                  >
                    {alert.shortLabel ?? alert.title}
                    {alert.count === undefined ? null : (
                      <Pill
                        pillStyle={SEVERITY_PILL_STYLE[alert.severity]}
                        size="small"
                      >
                        {alert.count}
                      </Pill>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </WidgetFrame>
  );
}
