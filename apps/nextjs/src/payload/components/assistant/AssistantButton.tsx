import type { Payload, PayloadRequest, TypedUser } from "payload";

import { adminRequest } from "~/lib/admin/provider-utils";
import { isModuleEnabled } from "~/lib/mod/enabled";
import { modAdminAssistant } from "~/mod/registry.payload.generated";
import { AssistantToggle } from "./AssistantToggle";

/**
 * The assistant button at the top right of every admin page
 * (`admin.components.actions`, next to Alerts). Only for a signed-in staff
 * member, and only while the module that draws the assistant (manifest
 * `admin.assistant`) is installed and enabled. It also tells the dock
 * (AssistantDock) what to draw, so nothing opens without it.
 */
export async function AssistantButton(props: {
  req?: PayloadRequest;
  payload: Payload;
  user?: TypedUser | null;
}) {
  const assistant = modAdminAssistant;
  if (!assistant) return null;
  const req = await adminRequest(props);
  if (!req) return null;
  if (!(await isModuleEnabled(assistant.module))) return null;
  return (
    <AssistantToggle
      component={assistant.component}
      label={assistant.label}
      module={assistant.module}
    />
  );
}
