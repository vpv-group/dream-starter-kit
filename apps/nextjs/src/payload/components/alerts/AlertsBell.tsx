import type { Payload, PayloadRequest, TypedUser } from "payload";

import { bellCount, POPUP_MAX } from "~/lib/admin/attention";
import { getAlerts } from "~/lib/admin/attention-server";
import { adminRequest } from "~/lib/admin/provider-utils";
import { AlertsBellClient } from "./AlertsBellClient";

/**
 * The Alerts button at the top right of every admin page
 * (`admin.components.actions`): a count of what needs someone, and a popup
 * with the most urgent alerts and a link to all of them
 * (lib/admin/attention-server.ts). Staff see only what they may act on.
 */
export async function AlertsBell(props: {
  req?: PayloadRequest;
  payload: Payload;
  user?: TypedUser | null;
}) {
  const req = await adminRequest(props);
  if (!req) return null;
  const { active } = await getAlerts(req).catch(() => ({ active: [] }));
  return (
    <AlertsBellClient
      alerts={active.slice(0, POPUP_MAX).map((alert) => ({
        key: alert.key,
        severity: alert.severity,
        title: alert.title,
        href: alert.href,
        actionLabel: alert.actionLabel,
      }))}
      count={bellCount(active)}
      total={active.length}
    />
  );
}
