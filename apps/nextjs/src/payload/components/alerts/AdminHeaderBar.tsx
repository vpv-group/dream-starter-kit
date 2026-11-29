import type { Payload, PayloadRequest, TypedUser } from "payload";
import { Banner, Button } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import { getAlerts } from "~/lib/admin/attention-server";
import { adminRequest } from "~/lib/admin/provider-utils";
import { UpdatesAlert } from "../updates/UpdatesAlert";

import "./alerts.css";

/**
 * The one bar above every admin page (`admin.components.header`): the most
 * urgent critical alert when there is one, with its one action; otherwise
 * the "Updates available" bar (admins). Never both, so the page keeps its
 * room.
 */
export async function AdminHeaderBar(props: {
  req?: PayloadRequest;
  payload: Payload;
  user?: TypedUser | null;
}) {
  const req = await adminRequest(props);
  if (!req) return null;
  const { active } = await getAlerts(req).catch(() => ({ active: [] }));
  const critical = active.find((alert) => alert.severity === "critical");
  if (!critical) {
    return <UpdatesAlert {...(props as Parameters<typeof UpdatesAlert>[0])} />;
  }
  return (
    <Banner className="kit-critical-bar" type="error">
      <span>
        <strong>{critical.title}</strong>
        {critical.description ? ` ${critical.description}` : ""}
      </span>
      <Button
        buttonStyle="secondary"
        el="link"
        size="small"
        url={formatAdminURL({
          adminRoute: req.payload.config.routes.admin,
          path: critical.href as `/${string}`,
        })}
      >
        {critical.actionLabel}
      </Button>
    </Banner>
  );
}
