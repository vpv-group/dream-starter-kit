/**
 * `@acme/mod-crm/admin-ui` — the CRM's settings UI kit, for sibling modules
 * whose /admin settings should look exactly like the CRM's (Payload's admin
 * styles: group, radio, select, checkbox, table, drawer, toasts).
 *
 * Write the settings screen once against `SettingsUi` (`useSettingsUi()`),
 * then render it inside:
 *
 *   <SettingsUiProvider value={payloadSettingsUi}>
 *     <div className={PAYLOAD_SCOPE_CLASS}>
 *       <style>{PAYLOAD_SCOPE_CSS}</style>
 *       <PayloadToaster />
 *       …
 *     </div>
 *   </SettingsUiProvider>
 *
 * The same screen renders in the app with `shadcnSettingsUi`.
 * (Candidate to move into @acme/mod-kit once a second kit module needs it.)
 */
export type { SelectOption, SettingsUi } from "../web/views/settings-ui";
export {
  SettingsUiProvider,
  shadcnSettingsUi,
  useSettingsUi,
} from "../web/views/settings-ui";
export {
  PAYLOAD_SCOPE_CSS,
  payloadSettingsUi,
  PayloadToaster,
} from "./payload-ui";

/** The wrapper class PAYLOAD_SCOPE_CSS is scoped to. */
export const PAYLOAD_SCOPE_CLASS = "crm-admin-settings";
