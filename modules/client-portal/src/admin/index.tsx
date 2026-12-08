"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Mail, Plug, ShieldCheck, Ticket } from "lucide-react";

import type { SettingsUi } from "@acme/mod-crm/admin-ui";
import {
  PAYLOAD_SCOPE_CLASS,
  PAYLOAD_SCOPE_CSS,
  payloadSettingsUi,
  PayloadToaster,
  SettingsUiProvider,
} from "@acme/mod-crm/admin-ui";

import type { PortalSettings } from "../types";
import {
  messageOf,
  usePortalApi,
  usePortalDb,
  usePortalMe,
  usePortalSettings,
  useSavePortalSettings,
} from "../hooks/use-portal";

/** Joins class names (admin code can't use `cn` from @acme/ui). */
function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

const ui: SettingsUi = payloadSettingsUi;

const SECTIONS = [
  { id: "access", label: "Access", icon: ShieldCheck },
  { id: "tickets", label: "Tickets", icon: Ticket },
  { id: "email", label: "Messages & email", icon: Mail },
  { id: "forms", label: "Forms & quotes", icon: ClipboardList },
  { id: "integrations", label: "Integrations", icon: Plug },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

/**
 * The client portal's settings on its page in /admin (Modules → Client
 * portal; manifest admin.settingsComponent), drawn in Payload's admin
 * style with the CRM's settings kit (@acme/mod-crm/admin-ui) so the two
 * modules' settings look the same. Runs as the signed-in staff member:
 * the database (mod_client_portal_save_settings, RLS) decides.
 */
export function AdminSettings() {
  const [section, setSection] = useState<SectionId>("access");
  return (
    <SettingsUiProvider value={payloadSettingsUi}>
      <div className={PAYLOAD_SCOPE_CLASS}>
        <style>{PAYLOAD_SCOPE_CSS}</style>
        <PayloadToaster />
        <div className="field-type group-field group-field--top-level mb-0!">
          <div className="group-field__wrap">
            <div className="group-field__header">
              <header>
                <h3 className="group-field__title max-[768px]:text-[18px]! max-[768px]:leading-[24px]!">
                  Client portal
                </h3>
                <div className="field-description">
                  The client side of Dream CRM: who gets in, how tickets look to
                  clients, reply by email, forms, quotes and integrations.
                </div>
              </header>
            </div>
            <ui.Layout
              nav={
                <ui.Nav
                  items={SECTIONS}
                  current={section}
                  onSelect={(id) => setSection(id as SectionId)}
                />
              }
            >
              <Body section={section} />
            </ui.Layout>
          </div>
        </div>
      </div>
    </SettingsUiProvider>
  );
}

function Body({ section }: { section: SectionId }) {
  const settings = usePortalSettings();
  const save = useSavePortalSettings();
  if (settings.isPending) return <ui.Skeleton height={320} />;
  if (settings.isError)
    return (
      <div className="banner banner--type-error">
        <span className="banner__content">{messageOf(settings.error)}</span>
      </div>
    );
  const s = settings.data;
  const set = (patch: Partial<PortalSettings>, message = "Saved.") =>
    save.mutate(patch, {
      onSuccess: () => ui.toast.success(message),
      onError: (e) => ui.toast.error(messageOf(e)),
    });
  switch (section) {
    case "access":
      return <AccessSection s={s} set={set} busy={save.isPending} />;
    case "tickets":
      return <TicketsSection s={s} set={set} />;
    case "email":
      return <EmailSection s={s} set={set} />;
    case "forms":
      return <FormsSection s={s} set={set} />;
    case "integrations":
      return <IntegrationsSection />;
  }
}

type Setter = (patch: Partial<PortalSettings>, message?: string) => void;

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------

const ACCESS: {
  value: PortalSettings["access"];
  label: string;
  description: string;
}[] = [
  {
    value: "invited",
    label: "Invited accounts and people",
    description:
      "Clients get in when staff open the portal to their account or invite them (Portal access on any CRM account or contact).",
  },
  {
    value: "everyone",
    label: "Everyone with an account",
    description:
      "Every customer who signs up (a contact in the company CRM) can use the portal. You can still disable individuals.",
  },
  {
    value: "off",
    label: "Off",
    description: "Only staff. Clients don't see the portal in the menu.",
  },
];

function AccessSection({
  s,
  set,
  busy,
}: {
  s: PortalSettings;
  set: Setter;
  busy: boolean;
}) {
  const me = usePortalMe();
  return (
    <ui.Stack>
      {me.data && !me.data.has_company_crm ? (
        <div className="banner banner--type-info">
          <span className="banner__content">
            The portal needs the company CRM. Open the CRM at /a/crm once to
            create it; customers who sign up become its contacts.
          </span>
        </div>
      ) : null}
      <div
        className={cn(
          "field-type radio-group radio-group--layout-vertical mb-[var(--spacing-field,var(--base))]",
          busy && "radio-group--read-only",
        )}
        role="radiogroup"
        aria-labelledby="portal-access-label"
      >
        <span className="field-label" id="portal-access-label">
          Who can use the portal
        </span>
        <div className="field-type__wrap">
          <ul className="radio-group--group">
            {ACCESS.map((o) => {
              const selected = s.access === o.value;
              const id = `portal-access-${o.value}`;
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
                        name="portal-access"
                        value={o.value}
                        checked={selected}
                        disabled={busy}
                        onChange={() =>
                          set({ access: o.value }, "Access updated.")
                        }
                      />
                      <span className="radio-input__styled-radio shrink-0" />
                      <span className="radio-input__label">
                        <span className="block">{o.label}</span>
                        <span className="block text-[var(--theme-elevation-500)]">
                          {o.description}
                        </span>
                      </span>
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="field-description">
          Enforced in the database: people without access can&apos;t read any
          ticket, message or quote, and staff-only data never reaches clients.
        </div>
      </div>
      <ui.Section
        title="A client's company"
        description="Workspaces keep the portal, Projects and the CRM in step: the company is the CRM account linked to the client's workspace."
      >
        <ui.SelectField
          id="portal-tenancy"
          label="Company comes from"
          value={s.tenancy}
          onChange={(v) =>
            set(
              { tenancy: v as PortalSettings["tenancy"] },
              v === "workspace"
                ? "Clients now see their workspace's company. Projects is locked to Companies."
                : "Saved.",
            )
          }
          options={[
            {
              value: "workspace",
              label:
                "Their workspace (every member is a client of its account; Projects shows in the portal)",
            },
            {
              value: "account",
              label: "Their CRM contact's account (and their workspaces')",
            },
          ]}
        />
      </ui.Section>
      <ui.Section
        title="What clients see"
        description="Per account, staff can override this on the account's Portal access page."
      >
        <ui.SelectField
          id="portal-visibility"
          label="Tickets visible to a client"
          value={s.default_visibility}
          onChange={(v) =>
            set({
              default_visibility: v as PortalSettings["default_visibility"],
            })
          }
          options={[
            {
              value: "account",
              label: "Their company's tickets (everyone at the account)",
            },
            { value: "own", label: "Only tickets they opened" },
          ]}
        />
      </ui.Section>
    </ui.Stack>
  );
}

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------

const TONES = ["neutral", "info", "success", "warning", "destructive"];

function TicketsSection({ s, set }: { s: PortalSettings; set: Setter }) {
  const me = usePortalMe();
  const [types, setTypes] = useState(s.client_types.join(", "));
  const [priorities, setPriorities] = useState(s.client_priorities.join(", "));
  const statuses = me.data?.statuses ?? [];
  const label = (value: string) => s.status_labels[value] ?? {};
  const setLabel = (
    value: string,
    patch: { label?: string; tone?: string; waiting?: boolean },
  ) =>
    set({
      status_labels: {
        ...s.status_labels,
        [value]: { ...label(value), ...patch },
      },
    });
  return (
    <ui.Stack>
      <ui.Section
        title="Status labels"
        description="Tickets are CRM cases. Choose what each case status is called in the portal. “Waiting on client” statuses are highlighted for the client and listed under Waiting on you."
        flush
      >
        <ui.Table>
          <ui.THead>
            <ui.Tr>
              <ui.Th>CRM status</ui.Th>
              <ui.Th>Clients see</ui.Th>
              <ui.Th>Tone</ui.Th>
              <ui.Th>Waiting on client</ui.Th>
            </ui.Tr>
          </ui.THead>
          <ui.TBody>
            {statuses.map((st) => (
              <StatusRow
                key={st.value}
                value={st.value}
                current={label(st.value)}
                fallback={st.label}
                onSave={(patch) => setLabel(st.value, patch)}
              />
            ))}
          </ui.TBody>
        </ui.Table>
      </ui.Section>
      <ui.Section
        title="New tickets"
        description="What clients may choose when they open a ticket. Values come from the CRM's case picklists."
      >
        <ui.Grid>
          <ui.TextField
            id="portal-types"
            label="Types clients can pick"
            hint="Comma-separated, from the CRM's Case Type picklist."
            value={types}
            onChange={setTypes}
            onSave={() => set({ client_types: split(types) })}
          />
          <ui.TextField
            id="portal-priorities"
            label="Priorities clients can pick"
            hint="Comma-separated, from the CRM's Case Priority picklist."
            value={priorities}
            onChange={setPriorities}
            onSave={() => set({ client_priorities: split(priorities) })}
          />
        </ui.Grid>
        <ui.ToggleField
          id="portal-round-robin"
          label="Assign new tickets round-robin"
          description="Uses the CRM's round-robin list, then its default owner, then the longest-serving staff member."
          checked={s.assign_round_robin}
          onChange={(v) => set({ assign_round_robin: v })}
        />
      </ui.Section>
      <ui.Section title="When a client replies">
        <ui.ToggleField
          id="portal-reopen"
          label="Move waiting or closed tickets back to work"
          description="A reply from the client (in the portal or by email) moves a waiting or closed case to the status below."
          checked={s.reopen_on_reply}
          onChange={(v) => set({ reopen_on_reply: v })}
        />
        <ui.SelectField
          id="portal-reply-status"
          label="Status after a client reply"
          value={s.reply_status}
          onChange={(v) => set({ reply_status: v })}
          options={statuses
            .filter((st) => !st.closed)
            .map((st) => ({ value: st.value, label: st.value }))}
        />
      </ui.Section>
    </ui.Stack>
  );
}

function StatusRow({
  value,
  current,
  fallback,
  onSave,
}: {
  value: string;
  current: { label?: string; tone?: string; waiting?: boolean };
  fallback: string;
  onSave: (patch: { label?: string; tone?: string; waiting?: boolean }) => void;
}) {
  const [text, setText] = useState(current.label ?? fallback);
  return (
    <ui.Tr>
      <ui.Td className="font-medium">{value}</ui.Td>
      <ui.Td>
        <ui.TextField
          id={`status-${value}`}
          value={text}
          onChange={setText}
          onSave={() => onSave({ label: text.trim() || value })}
        />
      </ui.Td>
      <ui.Td>
        <ui.SelectField
          id={`tone-${value}`}
          ariaLabel={`Tone for ${value}`}
          compact
          width="w-36"
          value={current.tone ?? "neutral"}
          onChange={(tone) => onSave({ tone })}
          options={TONES.map((t) => ({
            value: t,
            label: t.charAt(0).toUpperCase() + t.slice(1),
          }))}
        />
      </ui.Td>
      <ui.Td>
        <ui.CheckboxField
          id={`waiting-${value}`}
          label=""
          checked={current.waiting === true}
          onChange={(waiting) => onSave({ waiting })}
        />
      </ui.Td>
    </ui.Tr>
  );
}

function split(v: string): string[] {
  return v
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Messages & email
// ---------------------------------------------------------------------------

interface Setup {
  forms: { id: string; title: string }[];
  inboundSecretSet: boolean;
  cronSecretSet: boolean;
}

function useSetup() {
  const call = usePortalApi();
  return useQuery({
    queryKey: ["client-portal", "admin-setup"],
    queryFn: () => call<Setup>("/staff/setup"),
  });
}

interface CategoryRow {
  key: string;
  label: string;
  audience: string;
  default_channels: string[];
}

function EmailSection({ s, set }: { s: PortalSettings; set: Setter }) {
  const setup = useSetup();
  const db = usePortalDb();
  const [domain, setDomain] = useState(s.inbound_domain ?? "");
  const [local, setLocal] = useState(s.reply_local);
  const categories = useQuery({
    queryKey: ["client-portal", "admin-categories"],
    queryFn: async () => {
      const { data, error } = await (db as unknown as SupabaseClient)
        .from("mod_notifications_categories")
        .select("key, label, audience, default_channels")
        .eq("module", "client-portal")
        .order("key");
      if (error) throw error;
      const rows: CategoryRow[] = data;
      return rows;
    },
  });
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <ui.Stack>
      <ui.Section title="Messages">
        <ui.ToggleField
          id="portal-messaging"
          label="Clients can message your team"
          description="Conversations land in Messages (/a/messages, with All workspaces picked). Staff can turn one into a CRM case."
          checked={s.messaging_enabled}
          onChange={(v) => set({ messaging_enabled: v })}
        />
      </ui.Section>
      <ui.Section
        title="Reply by email"
        description="Ticket and message emails carry a signed reply address; replies come back through your inbound email provider and land on the right ticket or conversation."
      >
        <ui.ToggleField
          id="portal-reply-email"
          label="Accept replies by email"
          description="Needs an inbound domain (MX pointing at your provider) and the webhook below."
          checked={s.reply_by_email}
          onChange={(v) => set({ reply_by_email: v })}
        />
        <ui.Grid>
          <ui.TextField
            id="portal-reply-local"
            label="Address name"
            hint="The part before +… (support → support+c.…@domain)."
            value={local}
            onChange={setLocal}
            onSave={() => set({ reply_local: local.trim().toLowerCase() })}
          />
          <ui.TextField
            id="portal-inbound-domain"
            label="Inbound domain"
            hint="For example reply.example.com."
            value={domain}
            onChange={setDomain}
            onSave={() =>
              set({ inbound_domain: domain.trim().toLowerCase() || null })
            }
          />
        </ui.Grid>
        <ui.ToggleField
          id="portal-email-to-case"
          label="New emails become cases"
          description="An email without a reply address, from a known contact, opens a new case (Email-to-Case)."
          checked={s.email_to_case}
          onChange={(v) => set({ email_to_case: v })}
        />
        <ui.Note>
          Webhook:{" "}
          <code>
            {origin}/api/mod/client-portal/email/inbound?provider=postmark
          </code>{" "}
          (or sendgrid, mailgun, generic). Authenticate with{" "}
          <code>MOD_CLIENT_PORTAL_INBOUND_SECRET</code> as the basic-auth
          password —{" "}
          {setup.isPending
            ? "checking…"
            : setup.data?.inboundSecretSet
              ? "it is set on the server."
              : "it is NOT set on the server yet."}
        </ui.Note>
      </ui.Section>
      <ui.Section
        title="Notifications"
        description="The portal emits these through the notifications module, which delivers them (in-app and push today; email once its email channel ships). Channels and preferences are managed there."
        flush
      >
        {categories.isPending ? (
          <ui.Skeleton height={120} />
        ) : (
          <ui.Table>
            <ui.THead>
              <ui.Tr>
                <ui.Th>Notification</ui.Th>
                <ui.Th>For</ui.Th>
                <ui.Th>Channels</ui.Th>
              </ui.Tr>
            </ui.THead>
            <ui.TBody>
              {(categories.data ?? []).map((c) => (
                <ui.Tr key={c.key}>
                  <ui.Td>
                    <span className="block font-medium">{c.label}</span>
                    <code className="text-[var(--theme-elevation-500)]">
                      {c.key}
                    </code>
                  </ui.Td>
                  <ui.Td>
                    {c.audience === "client"
                      ? "Clients"
                      : c.audience === "staff"
                        ? "Staff"
                        : "Everyone"}
                  </ui.Td>
                  <ui.Td>{c.default_channels.join(", ")}</ui.Td>
                </ui.Tr>
              ))}
            </ui.TBody>
          </ui.Table>
        )}
      </ui.Section>
    </ui.Stack>
  );
}

// ---------------------------------------------------------------------------
// Forms & quotes
// ---------------------------------------------------------------------------

interface FormRoute {
  form_id: string;
  show_in_portal: boolean;
  action: "case" | "opportunity" | "store";
  case_type: string | null;
  case_priority: string | null;
  opportunity_stage: string | null;
  title: string | null;
  description: string | null;
  sort_order: number;
}

function FormsSection({ s, set }: { s: PortalSettings; set: Setter }) {
  const setup = useSetup();
  const db = usePortalDb();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [days, setDays] = useState(String(s.quote_valid_days));
  const [currency, setCurrency] = useState(s.quote_currency);
  const [stage, setStage] = useState(s.quote_accept_stage);
  const [terms, setTerms] = useState(s.quote_terms ?? "");
  const routes = useQuery({
    queryKey: ["client-portal", "admin-form-routes"],
    queryFn: async () => {
      const { data, error } = await db
        .from("mod_client_portal_form_routes")
        .select("*");
      if (error) throw error;
      return data as FormRoute[];
    },
  });
  const byId = new Map((routes.data ?? []).map((r) => [r.form_id, r]));
  return (
    <ui.Stack>
      <ui.Section
        title="Forms"
        description="The kit's Marketing → Forms. Choose which appear under Requests in the portal and what a submission does."
      >
        <ui.ToggleField
          id="portal-forms"
          label="Show request forms in the portal"
          description="Clients see the forms below that are switched on."
          checked={s.forms_enabled}
          onChange={(v) => set({ forms_enabled: v })}
        />
      </ui.Section>
      <ui.Section title="Portal forms" flush>
        {setup.isPending ? (
          <ui.Skeleton height={120} />
        ) : !setup.data?.forms.length ? (
          <ui.Empty
            icon={ClipboardList}
            title="No forms yet"
            description="Create one under Marketing → Forms."
          />
        ) : (
          <ui.Table>
            <ui.THead>
              <ui.Tr>
                <ui.Th>Form</ui.Th>
                <ui.Th>In the portal</ui.Th>
                <ui.Th>A submission</ui.Th>
                <ui.Th />
              </ui.Tr>
            </ui.THead>
            <ui.TBody>
              {setup.data.forms.map((f) => {
                const r = byId.get(f.id);
                return (
                  <ui.Tr key={f.id} muted={!r?.show_in_portal}>
                    <ui.Td className="font-medium">{r?.title ?? f.title}</ui.Td>
                    <ui.Td>{r?.show_in_portal ? "Shown" : "Hidden"}</ui.Td>
                    <ui.Td>
                      {!r
                        ? "—"
                        : r.action === "case"
                          ? `Opens a case${r.case_type ? ` (${r.case_type})` : ""}`
                          : r.action === "opportunity"
                            ? "Creates an opportunity"
                            : "Is stored only"}
                    </ui.Td>
                    <ui.Td className="text-right">
                      <ui.Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditing(f)}
                      >
                        Edit
                      </ui.Button>
                    </ui.Td>
                  </ui.Tr>
                );
              })}
            </ui.TBody>
          </ui.Table>
        )}
      </ui.Section>
      {editing ? (
        <FormRouteDialog
          form={editing}
          route={byId.get(editing.id) ?? null}
          onClose={() => setEditing(null)}
          onSaved={() =>
            void qc.invalidateQueries({
              queryKey: ["client-portal", "admin-form-routes"],
            })
          }
        />
      ) : null}
      <ui.Section
        title="Quotes"
        description="Staff draft quotes from opportunities (staff quotes in the client portal); clients accept or decline them."
      >
        <ui.ToggleField
          id="portal-quotes"
          label="Show quotes in the portal"
          description="Clients see quotes sent to them and can accept or decline."
          checked={s.quotes_enabled}
          onChange={(v) => set({ quotes_enabled: v })}
        />
        <ui.Grid>
          <ui.TextField
            id="portal-quote-days"
            label="Valid for (days)"
            narrow
            inputMode="numeric"
            value={days}
            onChange={setDays}
            onSave={() =>
              set({
                quote_valid_days: Math.max(
                  1,
                  Math.min(365, Number(days) || 30),
                ),
              })
            }
          />
          <ui.TextField
            id="portal-quote-currency"
            label="Currency"
            narrow
            value={currency}
            onChange={setCurrency}
            onSave={() =>
              set({ quote_currency: currency.trim().toUpperCase() })
            }
          />
          <ui.TextField
            id="portal-quote-stage"
            label="Opportunity stage when accepted"
            hint="A CRM opportunity stage, e.g. Closed Won."
            value={stage}
            onChange={setStage}
            onSave={() => set({ quote_accept_stage: stage.trim() })}
          />
        </ui.Grid>
        <ui.TextareaField
          id="portal-quote-terms"
          label="Default terms"
          value={terms}
          onChange={setTerms}
          rows={4}
          wide
        />
        <ui.Button
          variant="secondary"
          size="sm"
          onClick={() => set({ quote_terms: terms.trim() || null })}
        >
          Save terms
        </ui.Button>
      </ui.Section>
    </ui.Stack>
  );
}

function FormRouteDialog({
  form,
  route,
  onClose,
  onSaved,
}: {
  form: { id: string; title: string };
  route: FormRoute | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const db = usePortalDb();
  const [show, setShow] = useState(route?.show_in_portal ?? true);
  const [action, setAction] = useState<FormRoute["action"]>(
    route?.action ?? "case",
  );
  const [caseType, setCaseType] = useState(route?.case_type ?? "");
  const [priority, setPriority] = useState(route?.case_priority ?? "");
  const [stage, setStage] = useState(route?.opportunity_stage ?? "");
  const [title, setTitle] = useState(route?.title ?? "");
  const [description, setDescription] = useState(route?.description ?? "");
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await db.from("mod_client_portal_form_routes").upsert({
        form_id: form.id,
        show_in_portal: show,
        action,
        case_type: caseType.trim() || null,
        case_priority: priority.trim() || null,
        opportunity_stage: stage.trim() || null,
        title: title.trim() || null,
        description: description.trim() || null,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      ui.toast.success("Form saved.");
      onSaved();
      onClose();
    },
    onError: (e) => ui.toast.error(messageOf(e)),
  });
  return (
    <ui.Dialog
      title={form.title}
      description="How this form appears in the portal."
      onClose={onClose}
      footer={
        <>
          <ui.Button variant="secondary" onClick={onClose}>
            Cancel
          </ui.Button>
          <ui.Button onClick={() => save.mutate()} disabled={save.isPending}>
            Save
          </ui.Button>
        </>
      }
    >
      <ui.Grid columns={1}>
        <ui.CheckboxField
          id="route-show"
          label="Show in the portal"
          checked={show}
          onChange={setShow}
        />
        <ui.TextField
          id="route-title"
          label="Title in the portal (optional)"
          value={title}
          onChange={setTitle}
          placeholder={form.title}
        />
        <ui.TextareaField
          id="route-description"
          label="Description (optional)"
          value={description}
          onChange={setDescription}
          rows={2}
        />
        <ui.SelectField
          id="route-action"
          label="A submission"
          value={action}
          onChange={(v) => setAction(v as FormRoute["action"])}
          options={[
            {
              value: "case",
              label: "Opens a case (a ticket the client can follow)",
            },
            {
              value: "opportunity",
              label: "Creates an opportunity (for example a quote request)",
            },
            {
              value: "store",
              label: "Is stored only (Marketing → Forms → submissions)",
            },
          ]}
        />
        {action === "case" ? (
          <ui.Grid>
            <ui.TextField
              id="route-type"
              label="Case type"
              value={caseType}
              onChange={setCaseType}
              placeholder="e.g. Question"
            />
            <ui.TextField
              id="route-priority"
              label="Case priority"
              value={priority}
              onChange={setPriority}
              placeholder="e.g. Medium"
            />
          </ui.Grid>
        ) : action === "opportunity" ? (
          <ui.TextField
            id="route-stage"
            label="Opportunity stage"
            value={stage}
            onChange={setStage}
            placeholder="The first open stage"
          />
        ) : null}
      </ui.Grid>
    </ui.Dialog>
  );
}

// ---------------------------------------------------------------------------
// Integrations (sync providers)
// ---------------------------------------------------------------------------

interface ConnectionRow {
  id: string;
  provider: string;
  label: string;
  status: "active" | "paused" | "error";
  direction: string;
  last_synced_at: string | null;
  last_error: string | null;
}

function IntegrationsSection() {
  const db = usePortalDb();
  const qc = useQueryClient();
  const data = useQuery({
    queryKey: ["client-portal", "admin-integrations"],
    queryFn: async () => {
      const [p, c] = await Promise.all([
        db
          .from("mod_client_portal_providers")
          .select("slug, name, description, kinds, settings_href")
          .order("name"),
        db
          .from("mod_client_portal_connections")
          .select(
            "id, provider, label, status, direction, last_synced_at, last_error",
          )
          .order("created_at"),
      ]);
      if (p.error) throw p.error;
      if (c.error) throw c.error;
      return { providers: p.data, connections: c.data as ConnectionRow[] };
    },
  });
  const toggle = useMutation({
    mutationFn: async (c: ConnectionRow) => {
      const { error } = await db
        .from("mod_client_portal_connections")
        .update({
          status: c.status === "active" ? "paused" : "active",
          updated_at: new Date().toISOString(),
        })
        .eq("id", c.id);
      if (error) throw error;
    },
    onSuccess: () =>
      qc.invalidateQueries({
        queryKey: ["client-portal", "admin-integrations"],
      }),
    onError: (e) => ui.toast.error(messageOf(e)),
  });
  if (data.isPending) return <ui.Skeleton height={200} />;
  const providers = data.data?.providers ?? [];
  const connections = data.data?.connections ?? [];
  return (
    <ui.Stack>
      <ui.Section
        title="Sync with other tools"
        description="Adapter modules sync tickets with project-management tools (Linear, GitHub Issues, Monday, Notion, …). Install one with pnpm mod add; it appears here. Account and contact sync with HubSpot or Salesforce belongs to the CRM's connectors."
        flush
      >
        {!providers.length ? (
          <ui.Empty
            icon={Plug}
            title="No sync adapters installed"
            description="See the module's docs/SYNC.md for the provider contract and how to build one."
          />
        ) : (
          <ui.Table>
            <ui.THead>
              <ui.Tr>
                <ui.Th>Provider</ui.Th>
                <ui.Th>Connections</ui.Th>
                <ui.Th />
              </ui.Tr>
            </ui.THead>
            <ui.TBody>
              {providers.map((p) => (
                <ui.Tr key={p.slug}>
                  <ui.Td>
                    <span className="block font-medium">{p.name}</span>
                    <span className="block text-[var(--theme-elevation-500)]">
                      {p.description}
                    </span>
                  </ui.Td>
                  <ui.Td>
                    {connections.filter((c) => c.provider === p.slug).length}
                  </ui.Td>
                  <ui.Td className="text-right">
                    {p.settings_href ? (
                      <a
                        className="btn btn--style-secondary btn--size-small"
                        href={p.settings_href}
                      >
                        Set up
                      </a>
                    ) : null}
                  </ui.Td>
                </ui.Tr>
              ))}
            </ui.TBody>
          </ui.Table>
        )}
      </ui.Section>
      {connections.length ? (
        <ui.Section title="Connections" flush>
          <ui.Table>
            <ui.THead>
              <ui.Tr>
                <ui.Th>Connection</ui.Th>
                <ui.Th>Status</ui.Th>
                <ui.Th>Last sync</ui.Th>
                <ui.Th />
              </ui.Tr>
            </ui.THead>
            <ui.TBody>
              {connections.map((c) => (
                <ui.Tr key={c.id} muted={c.status === "paused"}>
                  <ui.Td>
                    <span className="block font-medium">{c.label}</span>
                    <span className="block text-[var(--theme-elevation-500)]">
                      {c.provider} · {c.direction}
                    </span>
                  </ui.Td>
                  <ui.Td>
                    <ui.Badge>{c.status}</ui.Badge>
                    {c.last_error ? (
                      <span className="block text-[var(--theme-error-500)]">
                        {c.last_error}
                      </span>
                    ) : null}
                  </ui.Td>
                  <ui.Td>
                    {c.last_synced_at
                      ? new Date(c.last_synced_at).toLocaleString()
                      : "Never"}
                  </ui.Td>
                  <ui.Td className="text-right">
                    <ui.Button
                      variant="ghost"
                      size="sm"
                      onClick={() => toggle.mutate(c)}
                    >
                      {c.status === "active" ? "Pause" : "Resume"}
                    </ui.Button>
                  </ui.Td>
                </ui.Tr>
              ))}
            </ui.TBody>
          </ui.Table>
        </ui.Section>
      ) : null}
    </ui.Stack>
  );
}
