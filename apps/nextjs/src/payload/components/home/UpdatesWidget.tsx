import { UpdatesWidgetClient } from "./UpdatesWidgetClient";

/**
 * Home → Updates (lib/admin/home-widgets.ts). A server component like the
 * other widgets, so Payload's server props stay on the server; the client
 * part polls the shared update status (../updates/updates-status.ts).
 */
export function UpdatesWidget() {
  return <UpdatesWidgetClient />;
}
