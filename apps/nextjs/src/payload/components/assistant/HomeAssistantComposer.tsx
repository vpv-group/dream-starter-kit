import type { Payload, PayloadRequest, TypedUser } from "payload";

import { adminRequest } from "~/lib/admin/provider-utils";
import { isModuleEnabled } from "~/lib/mod/enabled";
import { modAdminAssistant } from "~/mod/registry.payload.generated";
import { ModComponent } from "../ModComponent";

import "./assistant.css";

/**
 * The assistant's composer on Home, under the greeting (manifest
 * `admin.assistant.composer`). Sending from it opens the assistant full
 * width; it hides while the dock is open.
 */
export async function HomeAssistantComposer(props: {
  req?: PayloadRequest;
  payload: Payload;
  user?: TypedUser | null;
}) {
  const assistant = modAdminAssistant;
  if (!assistant?.composer) return null;
  const req = await adminRequest(props);
  if (!req) return null;
  if (!(await isModuleEnabled(assistant.module))) return null;
  return (
    <div className="kit-home-assistant">
      <ModComponent
        label={assistant.label}
        module={assistant.module}
        name={assistant.composer}
      />
    </div>
  );
}
