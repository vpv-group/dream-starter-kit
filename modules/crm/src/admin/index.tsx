"use client";

import type { CrmAccess } from "../hooks/use-crm";
import {
  messageOf,
  useCrmAccess,
  useSetCrmAccess,
  useWorkspaceStatus,
} from "../hooks/use-crm";
import { usePartnersInfo, useSetPartnersEnabled } from "../hooks/use-partners";
import { CrmSettingsView, SettingsUiProvider } from "../web/views/settings";
import {
  PAYLOAD_SCOPE_CSS,
  payloadSettingsUi,
  PayloadToaster,
} from "./payload-ui";

/** Joins class names (admin code can't use `cn` from @acme/ui). */
function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

const ui = payloadSettingsUi;

/**
 * The CRM's settings on its page in /admin (Modules → CRM; manifest
 * admin.settingsComponent). Who may use the CRM, then every setting of the
 * company CRM — the one CRM staff share, which receives product sign-ups.
 * Drawn with Payload's own admin styles (./payload-ui) so it reads as part
 * of the module's Payload form. Runs as the signed-in staff member:
 * Postgres (RLS + the CRM's RPCs) decides what they can change.
 */
export function AdminSettings() {
  const status = useWorkspaceStatus();
  return (
    <SettingsUiProvider value={payloadSettingsUi}>
      <div className="crm-admin-settings">
        <style>{PAYLOAD_SCOPE_CSS}</style>
        {/* The admin's own toaster is a different sonner copy; this one
            renders the module's save feedback as Payload toasts. */}
        <PayloadToaster />
        <AccessField />
        <PartnersField />
        <div className="field-type group-field group-field--top-level mb-0!">
          <div className="group-field__wrap">
            <div className="group-field__header">
              <header>
                {/* Payload shrinks h3 to body size on phones; keep it
                    above the section titles (h4) there. */}
                <h3 className="group-field__title max-[768px]:text-[18px]! max-[768px]:leading-[24px]!">
                  Company CRM
                </h3>
                <div className="field-description">
                  The CRM all staff share. Product sign-ups arrive here as
                  contacts, their workspaces as accounts.
                </div>
              </header>
            </div>
            {status.isPending ? (
              <ui.Skeleton height={384} />
            ) : status.isError ? (
              <div className="banner banner--type-error">
                <span className="banner__content">
                  {messageOf(status.error)}
                </span>
              </div>
            ) : (
              <CrmSettingsView embedded />
            )}
          </div>
        </div>
      </div>
    </SettingsUiProvider>
  );
}

const OPTIONS: { value: CrmAccess; label: string; description: string }[] = [
  {
    value: "staff",
    label: "Staff only",
    description:
      "Only people with staff access see the CRM. They all share the company CRM. Everyone else doesn't see it in the menu, and /a/crm sends them home.",
  },
  {
    value: "everyone",
    label: "Everyone signed in",
    description:
      "Every user also gets a CRM of their own: their workspace's CRM, or a personal one. Staff keep working in the company CRM.",
  },
];

const PARTNER_OPTIONS: {
  value: boolean;
  label: string;
  description: string;
}[] = [
  {
    value: false,
    label: "Off",
    description:
      "Only staff work in the company CRM. Partner companies, assignments and partner users are kept, but partners see nothing.",
  },
  {
    value: true,
    label: "On",
    description:
      "Outside collaborators (Partner users) work on the accounts and contacts you assign to their partner company: in the app, never /admin, and over MCP. Mark an account as a partner company from its page in the CRM. What partners may do is the Partner role in Settings → Roles & Permissions.",
  },
];

/** Partners on/off (CRM 1.7), as a Payload radio group field. */
function PartnersField() {
  const info = usePartnersInfo();
  const set = useSetPartnersEnabled();
  const readOnly = set.isPending;
  const enabled = info.data?.enabled ?? false;
  const choose = (on: boolean) =>
    set.mutate(on, {
      onSuccess: () =>
        ui.toast.success(on ? "Partners are on." : "Partners are off."),
      onError: (e) => ui.toast.error(messageOf(e)),
    });
  return (
    <div
      className={cn(
        "field-type radio-group radio-group--layout-vertical mb-[var(--spacing-field,var(--base))]",
        readOnly && "radio-group--read-only",
      )}
      role="radiogroup"
      aria-labelledby="crm-partners-label"
      aria-describedby="crm-partners-description"
    >
      <span className="field-label" id="crm-partners-label">
        Partners
      </span>
      <div className="field-type__wrap">
        {info.isPending ? (
          <ui.Skeleton height={88} />
        ) : (
          <ul className="radio-group--group">
            {PARTNER_OPTIONS.map((o) => {
              const selected = enabled === o.value;
              const id = `crm-partners-${o.value ? "on" : "off"}`;
              return (
                <li key={id} className="mb-[calc(var(--base)*0.4)]">
                  <label htmlFor={id}>
                    <div
                      className={cn(
                        "radio-input items-start!",
                        selected && "radio-input--is-selected",
                      )}
                    >
                      <input
                        id={id}
                        type="radio"
                        name="crm-partners"
                        checked={selected}
                        disabled={readOnly}
                        aria-describedby={`${id}-description`}
                        onChange={() => choose(o.value)}
                      />
                      <span
                        className={cn(
                          "radio-input__styled-radio shrink-0",
                          readOnly && "radio-input__styled-radio--disabled",
                        )}
                      />
                      <span className="radio-input__label">
                        <span className="block">{o.label}</span>
                        <span
                          id={`${id}-description`}
                          className="block text-[var(--theme-elevation-500)]"
                        >
                          {o.description}
                        </span>
                      </span>
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="field-description" id="crm-partners-description">
        Off by default. Turning it off never deletes partner companies or
        assignments; turning it back on restores the same access.
      </div>
    </div>
  );
}

/** Who can use the CRM, as a Payload radio group field. */
function AccessField() {
  const access = useCrmAccess();
  const setAccess = useSetCrmAccess();
  const readOnly = setAccess.isPending;
  const choose = (v: CrmAccess) =>
    setAccess.mutate(v, {
      onSuccess: () =>
        ui.toast.success(
          v === "staff"
            ? "The CRM is now limited to staff."
            : "Everyone signed in can now use the CRM.",
        ),
      onError: (e) => ui.toast.error(messageOf(e)),
    });
  return (
    <div
      className={cn(
        "field-type radio-group radio-group--layout-vertical mb-[var(--spacing-field,var(--base))]",
        readOnly && "radio-group--read-only",
      )}
      role="radiogroup"
      aria-labelledby="crm-access-label"
      aria-describedby="crm-access-description"
    >
      <span className="field-label" id="crm-access-label">
        Who can use the CRM
      </span>
      <div className="field-type__wrap">
        {access.isPending ? (
          <ui.Skeleton height={88} />
        ) : (
          <ul className="radio-group--group">
            {OPTIONS.map((o) => {
              const selected = (access.data ?? "staff") === o.value;
              const id = `crm-access-${o.value}`;
              return (
                <li key={o.value} className="mb-[calc(var(--base)*0.4)]">
                  <label htmlFor={id}>
                    <div
                      className={cn(
                        "radio-input items-start!",
                        selected && "radio-input--is-selected",
                      )}
                    >
                      <input
                        id={id}
                        type="radio"
                        name="crm-access"
                        value={o.value}
                        checked={selected}
                        disabled={readOnly}
                        aria-describedby={`${id}-description`}
                        onChange={() => choose(o.value)}
                      />
                      <span
                        className={cn(
                          "radio-input__styled-radio shrink-0",
                          readOnly && "radio-input__styled-radio--disabled",
                        )}
                      />
                      <span className="radio-input__label">
                        <span className="block">{o.label}</span>
                        <span
                          id={`${id}-description`}
                          className="block text-[var(--theme-elevation-500)]"
                        >
                          {o.description}
                        </span>
                      </span>
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="field-description" id="crm-access-description">
        Enforced in the database, not just hidden: people without access
        can&apos;t read or change any CRM data.
      </div>
    </div>
  );
}
