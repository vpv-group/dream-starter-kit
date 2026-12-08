"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Database,
  Download,
  Eye,
  ListChecks,
  Plus,
  RotateCcw,
  ScrollText,
  SlidersHorizontal,
  Trash2,
  Users,
} from "lucide-react";

import { StatusDot, TONES } from "@acme/ui/status-dot";

import type { PicklistValue, Workspace } from "../../hooks/use-crm";
import type { FieldDefinition } from "../../hooks/use-settings";
import type { CrmObjectKey } from "../../registry";
import type { SelectOption } from "./settings-ui";
import { formatDateTime, str } from "../../data/format";
import {
  memberName,
  messageOf,
  useCrmDb,
  useFieldDefinitions,
  useMembers,
  usePicklists,
  useSetOperatorCrm,
  useUpdateWorkspace,
  useUserId,
  useWorkspace,
  useWorkspaceStatus,
} from "../../hooks/use-crm";
import { downloadBytes, exportEverything } from "../../hooks/use-export";
import {
  useAuditLog,
  useDataTool,
  useRecycleBin,
  useReorderPicklist,
  useRestoreOrPurge,
  useSaveFieldDefinition,
  useSavePicklistValue,
  useSetMember,
} from "../../hooks/use-settings";
import {
  CRM_OBJECTS,
  CUSTOM_FIELD_OBJECTS,
  CUSTOM_FIELD_TYPES,
  PICKLIST_FIELDS,
  recordHref,
  toApiName,
  VISIBILITY_LEVELS,
  VISIBILITY_OBJECTS,
} from "../../registry";
import {
  asTone,
  OBJECT_ICONS,
  OwnerCell,
  PageHeader,
} from "../components/primitives";
import { useSettingsUi } from "./settings-ui";

export { SettingsUiProvider, shadcnSettingsUi } from "./settings-ui";
export type { SelectOption, SettingsUi } from "./settings-ui";

const SECTIONS = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "members", label: "Members & roles", icon: Users },
  { id: "visibility", label: "Record visibility", icon: Eye },
  { id: "picklists", label: "Picklists & stages", icon: ListChecks },
  { id: "fields", label: "Custom fields", icon: Building2 },
  { id: "recycle", label: "Recycle Bin", icon: Trash2 },
  { id: "data", label: "Data", icon: Database },
  { id: "audit", label: "Audit log", icon: ScrollText },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const options = (values: readonly string[]): SelectOption[] =>
  values.map((v) => ({ value: v, label: v }));

/**
 * The CRM's settings. In the app (/a/crm/settings) for workspace and
 * personal CRMs; the company CRM's settings live on the CRM's page in /admin
 * (`embedded`: no page header, framed by the admin page instead, and drawn
 * with Payload's admin components through `SettingsUiProvider`).
 */
export function CrmSettingsView({ embedded = false }: { embedded?: boolean }) {
  const ui = useSettingsUi();
  const status = useWorkspaceStatus();
  const workspace = useWorkspace();
  const [section, setSection] = useState<SectionId>("general");
  const isAdmin = status.data?.role === "admin";
  const personal = status.data?.personal ?? false;
  // A personal CRM has one person: no members, roles or visibility rules.
  const visible = SECTIONS.filter(
    (s) =>
      !(personal && (s.id === "members" || s.id === "visibility")) &&
      (isAdmin || s.id === "members" || s.id === "recycle"),
  );
  const current = visible.some((s) => s.id === section)
    ? section
    : (visible[0]?.id ?? "members");
  return (
    <div
      className={
        embedded ? undefined : "mx-auto flex w-full max-w-6xl flex-col gap-6"
      }
    >
      {embedded ? null : (
        <PageHeader
          icon={SlidersHorizontal}
          title="CRM settings"
          description={
            personal
              ? "Your personal CRM."
              : isAdmin
                ? "You're an admin of this workspace's CRM."
                : "Only CRM admins can change most settings."
          }
        />
      )}
      <ui.Layout
        nav={
          <ui.Nav
            items={visible}
            current={current}
            onSelect={(id) => setSection(id as SectionId)}
          />
        }
      >
        {!workspace.data ? (
          <ui.Skeleton height={384} />
        ) : current === "general" ? (
          <GeneralSettings
            ws={workspace.data}
            isStaff={status.data?.is_staff ?? false}
          />
        ) : current === "members" ? (
          <MembersSettings isAdmin={isAdmin} />
        ) : current === "visibility" ? (
          <VisibilitySettings ws={workspace.data} />
        ) : current === "picklists" ? (
          <PicklistSettings />
        ) : current === "fields" ? (
          <FieldSettings />
        ) : current === "recycle" ? (
          <RecycleBin />
        ) : current === "data" ? (
          <DataSettings ws={workspace.data} />
        ) : (
          <AuditLog />
        )}
      </ui.Layout>
    </div>
  );
}

// ---------------------------------------------------------------------------
// General
// ---------------------------------------------------------------------------

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "NZD",
  "CHF",
  "JPY",
  "SGD",
  "INR",
];

function GeneralSettings({ ws, isStaff }: { ws: Workspace; isStaff: boolean }) {
  const ui = useSettingsUi();
  const update = useUpdateWorkspace();
  const setOperator = useSetOperatorCrm();
  const members = useMembers();
  const [domains, setDomains] = useState(ws.employee_domains.join(", "));
  const [target, setTarget] = useState(
    ws.quarterly_target === null ? "" : String(ws.quarterly_target),
  );
  const [retention, setRetention] = useState(String(ws.retention_days));
  const save = (patch: Partial<Workspace>, msg = "Settings saved.") =>
    update.mutate(
      { scope_id: ws.scope_id, ...patch },
      {
        onSuccess: () => ui.toast.success(msg),
        onError: (e) => ui.toast.error(messageOf(e)),
      },
    );
  return (
    <ui.Stack>
      {(isStaff || ws.receives_signups) && (
        <ui.Section
          title="Product sign-ups"
          description="One CRM in the product, the operator CRM, receives everyone who signs up: each becomes a contact, their workspace an account, and their account emails and sign-ins appear on the timeline. Every other CRM stays private to its people."
        >
          {ws.receives_signups ? (
            <>
              <ui.Note>
                This is the company CRM: product sign-ups arrive here, and all
                staff work in it.
              </ui.Note>
              <ui.TextField
                id="crm-domains"
                label="Your team's email domains"
                value={domains}
                onChange={setDomains}
                placeholder="acme.com, acme.co.uk"
                hint="People on these domains, and members of this CRM's workspace, are your team: they're never added as contacts."
                onSave={() =>
                  save({
                    employee_domains: domains
                      .split(/[,\s]+/)
                      .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
                      .filter(Boolean),
                  })
                }
              />
            </>
          ) : (
            <ui.ToggleField
              id="crm-receives-signups"
              label="This CRM receives product sign-ups"
              description={
                isStaff
                  ? "Turning this on here turns it off for any other CRM."
                  : "Only staff can change which CRM receives sign-ups."
              }
              checked={ws.receives_signups}
              disabled={!isStaff || setOperator.isPending}
              onChange={(v) =>
                setOperator.mutate(
                  { scope: ws.scope_id, on: v },
                  {
                    onSuccess: () =>
                      ui.toast.success(
                        v
                          ? "This CRM now receives product sign-ups."
                          : "This CRM no longer receives sign-ups.",
                      ),
                    onError: (e) => ui.toast.error(messageOf(e)),
                  },
                )
              }
            />
          )}
        </ui.Section>
      )}
      <ui.Section title="Sales settings">
        <ui.Grid>
          <ui.SelectField
            id="crm-currency"
            label="Currency"
            value={ws.currency_iso_code}
            onChange={(v) => save({ currency_iso_code: v })}
            options={options(CURRENCIES)}
          />
          <ui.SelectField
            id="crm-fiscal-year"
            label="Fiscal year starts in"
            value={String(ws.fiscal_year_start_month)}
            onChange={(v) => save({ fiscal_year_start_month: Number(v) })}
            options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
          />
          <ui.TextField
            id="crm-target"
            label="Quarterly target"
            inputMode="decimal"
            value={target}
            onChange={setTarget}
            placeholder="900000"
            onSave={() =>
              save({
                quarterly_target: target.trim() === "" ? null : Number(target),
              })
            }
          />
          <ui.SelectField
            id="crm-default-owner"
            label="Default owner for new sign-ups and web leads"
            value={ws.default_owner_id ?? ""}
            onChange={(id) => save({ default_owner_id: id })}
            placeholder="Choose a member"
            options={(members.data ?? [])
              .filter((m) => m.role !== "read_only")
              .map((m) => ({ value: m.user_id, label: memberName(m) }))}
          />
        </ui.Grid>
      </ui.Section>
      <ui.Section title="Privacy">
        <ui.ToggleField
          id="crm-email-bodies"
          label="Store email bodies from Google sync"
          description="Off: only subject, participants and date are logged."
          checked={ws.log_email_bodies}
          onChange={(v) => save({ log_email_bodies: v })}
        />
        <ui.TextField
          id="crm-retention"
          label="Keep system emails and sign-in events for (days)"
          inputMode="numeric"
          narrow
          value={retention}
          onChange={setRetention}
          onSave={() =>
            save({
              retention_days: Math.max(
                30,
                Math.min(3650, Number(retention) || 365),
              ),
            })
          }
        />
      </ui.Section>
    </ui.Stack>
  );
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

const ROLES = [
  {
    value: "admin",
    label: "Admin",
    help: "Everything, including settings, fields and export",
  },
  {
    value: "manager",
    label: "Manager",
    help: "All records, reports and reassigning",
  },
  { value: "rep", label: "Rep", help: "Works records (subject to visibility)" },
  { value: "read_only", label: "Read-only", help: "Views records" },
];

const WORKSPACE_ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

/**
 * Workspace members and their CRM roles. Who belongs to the CRM is the
 * workspace's membership (invites live on the kit's workspace page);
 * workspace owners and admins are CRM admins, and an admin can give a
 * member the manager or read-only role.
 */
function MembersSettings({ isAdmin }: { isAdmin: boolean }) {
  const ui = useSettingsUi();
  const members = useMembers();
  const me = useUserId();
  const setMember = useSetMember();
  return (
    <ui.Section
      title="Members & roles"
      description="Everyone in this workspace uses its CRM. Workspace owners and admins are CRM admins; members are reps unless you choose another role."
      flush
      footer={
        <>
          <span>{ROLES.map((r) => `${r.label}: ${r.help}`).join(" · ")}.</span>
          <span>
            To add or remove people, invite them to the workspace or manage its
            members.{" "}
            <a className="text-foreground underline" href="/workspace">
              Open workspace settings
            </a>
          </span>
        </>
      }
    >
      <ui.Table>
        <ui.THead>
          <ui.Tr>
            <ui.Th>Member</ui.Th>
            <ui.Th>Workspace role</ui.Th>
            <ui.Th>CRM role</ui.Th>
          </ui.Tr>
        </ui.THead>
        <ui.TBody>
          {(members.data ?? []).map((m) => {
            const workspaceAdmin =
              m.workspace_role === "owner" || m.workspace_role === "admin";
            return (
              <ui.Tr key={m.user_id}>
                <ui.Td>
                  <div className="flex items-center gap-3">
                    <OwnerCell member={m} />
                    <span className="text-muted-foreground hidden text-xs sm:inline">
                      {m.email}
                    </span>
                    {m.user_id === me ? <ui.Badge>You</ui.Badge> : null}
                  </div>
                </ui.Td>
                <ui.Td className="text-muted-foreground">
                  {WORKSPACE_ROLE_LABEL[m.workspace_role ?? ""] ?? "—"}
                </ui.Td>
                <ui.Td>
                  {isAdmin && !workspaceAdmin ? (
                    <ui.SelectField
                      id={`crm-role-${m.user_id}`}
                      compact
                      width="w-36"
                      ariaLabel={`${memberName(m)} CRM role`}
                      value={m.role}
                      options={ROLES.filter((r) => r.value !== "admin")}
                      onChange={(v) =>
                        setMember.mutate(
                          { userId: m.user_id, role: v === "rep" ? null : v },
                          {
                            onError: (e) => ui.toast.error(messageOf(e)),
                            onSuccess: () =>
                              ui.toast.success(
                                `${memberName(m)}'s role updated.`,
                              ),
                          },
                        )
                      }
                    />
                  ) : (
                    ROLES.find((r) => r.value === m.role)?.label
                  )}
                </ui.Td>
              </ui.Tr>
            );
          })}
        </ui.TBody>
      </ui.Table>
    </ui.Section>
  );
}

// ---------------------------------------------------------------------------
// Visibility
// ---------------------------------------------------------------------------

const VIS = VISIBILITY_LEVELS.map((v) => ({ ...v }));

function VisibilitySettings({ ws }: { ws: Workspace }) {
  const ui = useSettingsUi();
  const update = useUpdateWorkspace();
  const vis = (ws.visibility ?? {}) as Record<string, string>;
  return (
    <ui.Section
      title="Record visibility"
      description={`Applies to reps. Admins and managers always see every record. Enforced in the database. ${VIS.map((x) => `${x.label}: ${x.help}`).join(" · ")}.`}
      flush
    >
      <ui.Table>
        <ui.TBody>
          {VISIBILITY_OBJECTS.map((o) => (
            <ui.Tr key={o}>
              <ui.Td className="font-medium">{CRM_OBJECTS[o].plural}</ui.Td>
              <ui.Td className="text-right">
                <div className="flex justify-end">
                  <ui.SelectField
                    id={`crm-visibility-${o}`}
                    compact
                    width="w-64"
                    ariaLabel={`${CRM_OBJECTS[o].plural} visibility`}
                    value={vis[o] ?? "public_rw"}
                    options={VIS}
                    onChange={(v) =>
                      update.mutate(
                        {
                          scope_id: ws.scope_id,
                          visibility: { ...vis, [o]: v },
                        },
                        {
                          onSuccess: () =>
                            ui.toast.success(
                              `${CRM_OBJECTS[o].plural}: ${VIS.find((x) => x.value === v)?.label}.`,
                            ),
                          onError: (e) => ui.toast.error(messageOf(e)),
                        },
                      )
                    }
                  />
                </div>
              </ui.Td>
            </ui.Tr>
          ))}
        </ui.TBody>
      </ui.Table>
    </ui.Section>
  );
}

// ---------------------------------------------------------------------------
// Picklists
// ---------------------------------------------------------------------------

const PICKLISTS = PICKLIST_FIELDS;

function PicklistSettings() {
  const ui = useSettingsUi();
  const [key, setKey] = useState(
    `${PICKLISTS[0]?.object}.${PICKLISTS[0]?.field}`,
  );
  const picklists = usePicklists();
  const reorder = useReorderPicklist();
  const [editing, setEditing] = useState<PicklistValue | "new" | null>(null);
  const pl =
    PICKLISTS.find((p) => `${p.object}.${p.field}` === key) ?? PICKLISTS[0];
  if (!pl) return null;
  const values = picklists.get(pl.object, pl.field, { all: true });
  const move = (i: number, d: -1 | 1) => {
    const ids = values.map((v) => v.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j] ?? "", ids[i] ?? ""];
    reorder.mutate(ids, { onError: (e) => ui.toast.error(messageOf(e)) });
  };
  return (
    <ui.Section
      title="Picklists & stages"
      flush
      actions={
        <>
          <ui.SelectField
            id="crm-picklist"
            compact
            width="w-52"
            ariaLabel="Picklist"
            value={key}
            onChange={setKey}
            options={PICKLISTS.map((p) => ({
              value: `${p.object}.${p.field}`,
              label: p.label,
            }))}
          />
          <ui.Button
            size="sm"
            icon={<Plus />}
            onClick={() => setEditing("new")}
          >
            Add value
          </ui.Button>
        </>
      }
      footer="Values keep their API name when relabelled, so imports and the Salesforce/HubSpot connectors stay in sync. Deactivate instead of deleting."
    >
      <ui.Table>
        <ui.THead>
          <ui.Tr>
            <ui.Th className="w-20">Order</ui.Th>
            <ui.Th>Value</ui.Th>
            {pl.meta === "stage" ? (
              <>
                <ui.Th className="text-right">Probability</ui.Th>
                <ui.Th>Forecast</ui.Th>
                <ui.Th>Closed / Won</ui.Th>
              </>
            ) : null}
            {pl.meta === "status" ? <ui.Th>Converted</ui.Th> : null}
            {pl.meta === "closed" ? <ui.Th>Closed</ui.Th> : null}
            <ui.Th>Active</ui.Th>
            <ui.Th />
          </ui.Tr>
        </ui.THead>
        <ui.TBody>
          {values.map((v, i) => (
            <ui.Tr key={v.id} muted={!v.is_active}>
              <ui.Td>
                <div className="flex">
                  <ui.Button
                    variant="ghost"
                    iconOnly
                    icon={<ArrowUp className="size-3.5" />}
                    ariaLabel={`Move ${v.label} up`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  />
                  <ui.Button
                    variant="ghost"
                    iconOnly
                    icon={<ArrowDown className="size-3.5" />}
                    ariaLabel={`Move ${v.label} down`}
                    disabled={i === values.length - 1}
                    onClick={() => move(i, 1)}
                  />
                </div>
              </ui.Td>
              <ui.Td>
                <span className="inline-flex items-center gap-2 font-medium">
                  <StatusDot tone={asTone(v.tone)} />
                  {v.label}
                </span>
                {v.label !== v.value ? (
                  <span className="text-muted-foreground ml-2 text-xs">
                    API: {v.value}
                  </span>
                ) : null}
              </ui.Td>
              {pl.meta === "stage" ? (
                <>
                  <ui.Td className="text-right tabular-nums">
                    {v.probability ?? "—"}%
                  </ui.Td>
                  <ui.Td>{v.forecast_category ?? "—"}</ui.Td>
                  <ui.Td>
                    {v.is_closed
                      ? v.is_won
                        ? "Closed · Won"
                        : "Closed · Lost"
                      : "Open"}
                  </ui.Td>
                </>
              ) : null}
              {pl.meta === "status" ? (
                <ui.Td>{v.is_converted ? "Yes" : ""}</ui.Td>
              ) : null}
              {pl.meta === "closed" ? (
                <ui.Td>{v.is_closed ? "Yes" : ""}</ui.Td>
              ) : null}
              <ui.Td>{v.is_active ? "Yes" : "Inactive"}</ui.Td>
              <ui.Td className="text-right">
                <ui.Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditing(v)}
                >
                  Edit
                </ui.Button>
              </ui.Td>
            </ui.Tr>
          ))}
        </ui.TBody>
      </ui.Table>
      {editing ? (
        <PicklistValueDialog
          pl={pl}
          value={editing === "new" ? null : editing}
          count={values.length}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </ui.Section>
  );
}

const FORECAST_CATEGORIES = [
  "Pipeline",
  "Best Case",
  "Commit",
  "Closed",
  "Omitted",
];

function PicklistValueDialog({
  pl,
  value,
  count,
  onClose,
}: {
  pl: (typeof PICKLISTS)[number];
  value: PicklistValue | null;
  count: number;
  onClose: () => void;
}) {
  const ui = useSettingsUi();
  const save = useSavePicklistValue();
  const picklists = usePicklists();
  const [label, setLabel] = useState(value?.label ?? "");
  const [apiValue, setApiValue] = useState(value?.value ?? "");
  const [tone, setTone] = useState(value?.tone ?? "neutral");
  const [probability, setProbability] = useState(
    value?.probability === null || value?.probability === undefined
      ? ""
      : String(value.probability),
  );
  const [forecast, setForecast] = useState(
    value?.forecast_category ?? "Pipeline",
  );
  const [closed, setClosed] = useState<"open" | "won" | "lost">(
    value?.is_closed ? (value.is_won ? "won" : "lost") : "open",
  );
  const [converted, setConverted] = useState(value?.is_converted ?? false);
  const [closedStatus, setClosedStatus] = useState(value?.is_closed ?? false);
  const [active, setActive] = useState(value?.is_active ?? true);
  const [hubspot, setHubspot] = useState(value?.hubspot_value ?? "");
  const pipelineId =
    pl.meta === "stage"
      ? (picklists.get(pl.object, pl.field, { all: true })[0]?.pipeline_id ??
        null)
      : null;
  const submit = () => {
    const v = apiValue.trim() || label.trim();
    save.mutate(
      {
        id: value?.id,
        values: {
          object: pl.object,
          field: pl.field,
          value: value ? value.value : v,
          label: label.trim(),
          tone,
          is_active: active,
          hubspot_value: hubspot.trim() || null,
          ...(value ? {} : { sort_order: count + 1, pipeline_id: pipelineId }),
          ...(pl.meta === "stage"
            ? {
                probability:
                  probability === ""
                    ? null
                    : Math.max(0, Math.min(100, Number(probability))),
                forecast_category: forecast,
                is_closed: closed !== "open",
                is_won: closed === "won",
              }
            : {}),
          ...(pl.meta === "status" ? { is_converted: converted } : {}),
          ...(pl.meta === "closed" ? { is_closed: closedStatus } : {}),
        },
      },
      {
        onSuccess: () => {
          ui.toast.success("Picklist saved.");
          onClose();
        },
        onError: (e) => ui.toast.error(messageOf(e)),
      },
    );
  };
  return (
    <ui.Dialog
      title={value ? `Edit "${value.label}"` : `New ${pl.label} value`}
      description={pl.label}
      onClose={onClose}
      footer={
        <>
          <ui.Button variant="secondary" onClick={onClose}>
            Cancel
          </ui.Button>
          <ui.Button
            onClick={submit}
            disabled={!label.trim() || save.isPending}
          >
            Save
          </ui.Button>
        </>
      }
    >
      <ui.Grid columns={1}>
        <ui.TextField
          id="pl-label"
          label="Label"
          value={label}
          onChange={setLabel}
        />
        {!value ? (
          <ui.TextField
            id="pl-api"
            label="API value (stored, matches Salesforce)"
            value={apiValue}
            onChange={setApiValue}
            placeholder={label}
          />
        ) : null}
        <ui.SelectField
          id="pl-tone"
          label="Tone"
          value={tone}
          onChange={setTone}
          options={TONES.map((t) => ({
            value: t,
            label: t.charAt(0).toUpperCase() + t.slice(1),
            icon: <StatusDot tone={t} />,
          }))}
        />
        {pl.meta === "stage" ? (
          <ui.Grid>
            <ui.TextField
              id="pl-prob"
              label="Probability (%)"
              inputMode="numeric"
              value={probability}
              onChange={setProbability}
            />
            <ui.SelectField
              id="pl-forecast"
              label="Forecast category"
              value={forecast}
              onChange={setForecast}
              options={options(FORECAST_CATEGORIES)}
            />
            <ui.SelectField
              id="pl-stage-type"
              label="Stage type"
              wide
              value={closed}
              onChange={(v) => setClosed(v as "open" | "won" | "lost")}
              options={[
                { value: "open", label: "Open" },
                { value: "won", label: "Closed · Won" },
                { value: "lost", label: "Closed · Lost" },
              ]}
            />
          </ui.Grid>
        ) : null}
        {pl.meta === "status" ? (
          <ui.CheckboxField
            id="pl-converted"
            label="Converted status (offered when converting a lead)"
            checked={converted}
            onChange={setConverted}
          />
        ) : null}
        {pl.meta === "closed" ? (
          <ui.CheckboxField
            id="pl-closed"
            label="Closed status (cases with this status count as closed)"
            checked={closedStatus}
            onChange={setClosedStatus}
          />
        ) : null}
        <ui.TextField
          id="pl-hs"
          label="HubSpot value (optional)"
          value={hubspot}
          onChange={setHubspot}
        />
        <ui.CheckboxField
          id="pl-active"
          label="Active"
          checked={active}
          onChange={setActive}
        />
      </ui.Grid>
    </ui.Dialog>
  );
}

// ---------------------------------------------------------------------------
// Custom fields
// ---------------------------------------------------------------------------

const FIELD_TYPES = CUSTOM_FIELD_TYPES;
const FIELD_OBJECTS = CUSTOM_FIELD_OBJECTS;

function FieldSettings() {
  const ui = useSettingsUi();
  const defs = useFieldDefinitions();
  const [object, setObject] = useState<CrmObjectKey>("account");
  const [editing, setEditing] = useState<FieldDefinition | "new" | null>(null);
  const rows = (defs.data ?? []).filter((d) => d.object === object);
  return (
    <ui.Section
      title="Custom fields"
      flush
      actions={
        <>
          <ui.SelectField
            id="crm-fields-object"
            compact
            width="w-40"
            ariaLabel="Object"
            value={object}
            onChange={(v) => setObject(v as CrmObjectKey)}
            options={FIELD_OBJECTS.map((o) => ({
              value: o,
              label: CRM_OBJECTS[o].label,
            }))}
          />
          <ui.Button
            size="sm"
            icon={<Plus />}
            onClick={() => setEditing("new")}
            disabled={rows.length >= 100}
          >
            New field
          </ui.Button>
        </>
      }
      footer={`${rows.length} of 100 custom fields used on ${CRM_OBJECTS[object].plural}.`}
    >
      {rows.length === 0 ? (
        <ui.Empty
          icon={Building2}
          title="No custom fields yet"
          description="Add fields your business needs — they appear in forms, record pages, list columns, filters, imports and exports, and map to Salesforce as __c fields."
        />
      ) : (
        <ui.Table>
          <ui.THead>
            <ui.Tr>
              <ui.Th>Label</ui.Th>
              <ui.Th>API name</ui.Th>
              <ui.Th>Type</ui.Th>
              <ui.Th>Section</ui.Th>
              <ui.Th>Status</ui.Th>
              <ui.Th />
            </ui.Tr>
          </ui.THead>
          <ui.TBody>
            {rows.map((d) => (
              <ui.Tr key={d.id} muted={!d.is_active}>
                <ui.Td className="font-medium">
                  {d.label}
                  {d.required ? (
                    <span className="text-destructive ml-1">*</span>
                  ) : null}
                </ui.Td>
                <ui.Td className="font-mono text-xs">{d.api_name}</ui.Td>
                <ui.Td>{FIELD_TYPES.find(([t]) => t === d.type)?.[1]}</ui.Td>
                <ui.Td>{d.section}</ui.Td>
                <ui.Td>{d.is_active ? "Active" : "Inactive"}</ui.Td>
                <ui.Td className="text-right">
                  <ui.Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(d)}
                  >
                    Edit
                  </ui.Button>
                </ui.Td>
              </ui.Tr>
            ))}
          </ui.TBody>
        </ui.Table>
      )}
      {editing ? (
        <FieldDialog
          object={object}
          def={editing === "new" ? null : editing}
          count={rows.length}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </ui.Section>
  );
}

function FieldDialog({
  object,
  def,
  count,
  onClose,
}: {
  object: CrmObjectKey;
  def: FieldDefinition | null;
  count: number;
  onClose: () => void;
}) {
  const ui = useSettingsUi();
  const save = useSaveFieldDefinition();
  const [label, setLabel] = useState(def?.label ?? "");
  const [type, setType] = useState(def?.type ?? "text");
  const [required, setRequired] = useState(def?.required ?? false);
  const [section, setSection] = useState(
    def?.section ?? "Additional Information",
  );
  const [help, setHelp] = useState(def?.help_text ?? "");
  const [picklistOptions, setPicklistOptions] = useState(
    Array.isArray(def?.picklist_values)
      ? (def.picklist_values as string[]).join("\n")
      : "",
  );
  const [inList, setInList] = useState(def?.show_in_list ?? false);
  const [active, setActive] = useState(def?.is_active ?? true);
  const [hubspot, setHubspot] = useState(def?.hubspot_property ?? "");
  const apiName = def?.api_name ?? toApiName(label);
  const sections = [
    ...new Set([
      ...CRM_OBJECTS[object].sections.filter((s) => s !== "System Information"),
      "Additional Information",
    ]),
  ];
  const submit = () =>
    save.mutate(
      {
        id: def?.id,
        values: {
          object,
          api_name: apiName,
          label: label.trim(),
          type,
          required,
          section,
          help_text: help.trim() || null,
          picklist_values:
            type === "picklist" || type === "multi_picklist"
              ? picklistOptions
                  .split("\n")
                  .map((o) => o.trim())
                  .filter(Boolean)
              : [],
          show_in_list: inList,
          is_active: active,
          hubspot_property: hubspot.trim() || null,
          ...(def ? {} : { sort_order: count + 1 }),
        },
      },
      {
        onSuccess: () => {
          ui.toast.success(`Field "${label}" saved.`);
          onClose();
        },
        onError: (e) => ui.toast.error(messageOf(e)),
      },
    );
  return (
    <ui.Dialog
      title={
        def ? `Edit ${def.label}` : `New ${CRM_OBJECTS[object].label} field`
      }
      description={
        <>
          API name <span className="font-mono">{apiName}</span>
          {def ? " (can't change)" : ""}
        </>
      }
      wide
      onClose={onClose}
      footer={
        <>
          <ui.Button variant="secondary" onClick={onClose}>
            Cancel
          </ui.Button>
          <ui.Button
            onClick={submit}
            disabled={!label.trim() || save.isPending}
          >
            Save
          </ui.Button>
        </>
      }
    >
      <ui.Grid>
        <ui.TextField
          id="cf-label"
          label="Label"
          wide
          value={label}
          onChange={setLabel}
          placeholder="Territory"
        />
        <ui.SelectField
          id="cf-type"
          label="Type"
          value={type}
          onChange={setType}
          disabled={!!def}
          options={FIELD_TYPES.map(([t, l]) => ({ value: t, label: l }))}
        />
        <ui.SelectField
          id="cf-section"
          label="Section"
          value={section}
          onChange={setSection}
          options={options(sections)}
        />
        {type === "picklist" || type === "multi_picklist" ? (
          <ui.TextareaField
            id="cf-options"
            label="Values (one per line)"
            wide
            rows={4}
            value={picklistOptions}
            onChange={setPicklistOptions}
          />
        ) : null}
        <ui.TextField
          id="cf-help"
          label="Help text"
          wide
          value={help}
          onChange={setHelp}
        />
        <ui.TextField
          id="cf-hs"
          label="HubSpot property (optional)"
          wide
          value={hubspot}
          onChange={setHubspot}
        />
        <ui.CheckboxField
          id="cf-required"
          label="Required"
          checked={required}
          onChange={setRequired}
        />
        <ui.CheckboxField
          id="cf-in-list"
          label="Show in list views"
          checked={inList}
          onChange={setInList}
        />
        <ui.CheckboxField
          id="cf-active"
          label="Active"
          checked={active}
          onChange={setActive}
        />
      </ui.Grid>
    </ui.Dialog>
  );
}

// ---------------------------------------------------------------------------
// Recycle Bin, data, audit
// ---------------------------------------------------------------------------

function RecycleBin() {
  const ui = useSettingsUi();
  const bin = useRecycleBin();
  const act = useRestoreOrPurge();
  const members = useMembers();
  return (
    <ui.Section
      title="Recycle Bin"
      description="Deleted records stay here for 30 days. Admins see everyone's; members see their own."
      flush
    >
      {bin.isLoading ? (
        <div className="p-4">
          <ui.Skeleton height={96} />
        </div>
      ) : (bin.data ?? []).length === 0 ? (
        <ui.Empty
          icon={Trash2}
          title="The Recycle Bin is empty"
          description="Records you delete appear here."
        />
      ) : (
        <ui.Table>
          <ui.THead>
            <ui.Tr>
              <ui.Th>Record</ui.Th>
              <ui.Th>Type</ui.Th>
              <ui.Th>Owner</ui.Th>
              <ui.Th>Deleted</ui.Th>
              <ui.Th />
            </ui.Tr>
          </ui.THead>
          <ui.TBody>
            {(bin.data ?? []).map((item) => {
              const Icon = OBJECT_ICONS[item.object];
              return (
                <ui.Tr key={`${item.object}-${item.id}`}>
                  <ui.Td className="font-medium">
                    <span className="inline-flex items-center gap-2">
                      <Icon className="text-muted-foreground size-4" />
                      {item.title}
                    </span>
                  </ui.Td>
                  <ui.Td>{CRM_OBJECTS[item.object].label}</ui.Td>
                  <ui.Td>
                    <OwnerCell
                      member={
                        item.owner_id
                          ? members.byId.get(item.owner_id)
                          : undefined
                      }
                    />
                  </ui.Td>
                  <ui.Td>{formatDateTime(item.deleted_at)}</ui.Td>
                  <ui.Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <ui.Button
                        variant="ghost"
                        size="sm"
                        icon={<RotateCcw />}
                        onClick={() =>
                          act.mutate(
                            { item, action: "restore" },
                            {
                              onSuccess: () =>
                                ui.toast.success(`Restored "${item.title}".`, {
                                  action: {
                                    label: "Open",
                                    onClick: () =>
                                      window.location.assign(
                                        recordHref(item.object, item.id),
                                      ),
                                  },
                                }),
                              onError: (e) => ui.toast.error(messageOf(e)),
                            },
                          )
                        }
                      >
                        Restore
                      </ui.Button>
                      <ui.Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Delete "${item.title}" permanently? This can't be undone.`,
                            )
                          )
                            act.mutate(
                              { item, action: "purge" },
                              { onError: (e) => ui.toast.error(messageOf(e)) },
                            );
                        }}
                      >
                        Delete
                      </ui.Button>
                    </div>
                  </ui.Td>
                </ui.Tr>
              );
            })}
          </ui.TBody>
        </ui.Table>
      )}
    </ui.Section>
  );
}

function ExportEverything({ ws }: { ws: Workspace }) {
  const ui = useSettingsUi();
  const db = useCrmDb();
  const defs = useFieldDefinitions();
  const members = useMembers();
  const [progress, setProgress] = useState<{
    step: string;
    pct: number;
  } | null>(null);
  const run = async () => {
    setProgress({ step: "Starting", pct: 0 });
    try {
      const { zip, counts } = await exportEverything(db, {
        orgId: ws.scope_id,
        workspaceName: "Dream CRM",
        currency: ws.currency_iso_code,
        fieldDefinitions: defs.data ?? [],
        members: members.data ?? [],
        onProgress: (step, done, total) =>
          setProgress({ step, pct: Math.round((done / total) * 100) }),
      });
      downloadBytes(
        `dream-crm-export-${new Date().toISOString().slice(0, 10)}.zip`,
        zip,
      );
      const records = Object.values(counts).reduce((a, b) => a + b, 0);
      ui.toast.success(`Exported ${records.toLocaleString()} rows.`);
    } catch (err) {
      ui.toast.error(messageOf(err));
    } finally {
      setProgress(null);
    }
  };
  return (
    <ui.Section
      title="Export everything"
      description="Your whole CRM as a .zip: one CSV per object in Salesforce import format (custom fields included), plus associations, timeline events, field history, logged emails, picklists and a manifest. It re-imports into Dream CRM, Salesforce or HubSpot. The data is yours."
    >
      {progress ? (
        <div className="space-y-3">
          <ui.Progress value={progress.pct} />
          <ui.Note>Reading {progress.step}…</ui.Note>
        </div>
      ) : (
        <div>
          <ui.Button
            icon={<Download />}
            onClick={() => void run()}
            disabled={!defs.isSuccess || !members.isSuccess}
          >
            Download export (.zip)
          </ui.Button>
        </div>
      )}
    </ui.Section>
  );
}

function DataSettings({ ws }: { ws: Workspace }) {
  const ui = useSettingsUi();
  const tool = useDataTool();
  const runTool = (
    t: Parameters<typeof tool.mutate>[0],
    ok: (r: unknown) => string,
  ) =>
    tool.mutate(t, {
      onSuccess: (r) => ui.toast.success(ok(r)),
      onError: (e) => ui.toast.error(messageOf(e)),
    });
  return (
    <ui.Stack>
      <ExportEverything ws={ws} />
      <ui.ActionRow
        title="Sync existing sign-ups"
        description={
          ws.receives_signups
            ? "Adds every product user and workspace that isn't in the CRM yet (your team is skipped)."
            : "Only the CRM that receives product sign-ups can sync them (General → Product sign-ups)."
        }
        action="Sync now"
        disabled={tool.isPending || !ws.receives_signups}
        onClick={() => runTool("backfill", (r) => `Synced: ${str(r)}`)}
      />
      <ui.ActionRow
        title="Refresh billing"
        description="Pulls plans, subscription status and MRR from the billing module onto contacts and accounts."
        action="Refresh"
        disabled={tool.isPending || !ws.receives_signups}
        onClick={() =>
          runTool("refresh_billing", (r) => `${str(r, "0")} contacts updated.`)
        }
      />
      <ui.ActionRow
        title="Remove sample data"
        description="Deletes only the records created by “Load sample data”."
        action="Remove"
        disabled={tool.isPending}
        onClick={() => runTool("remove_sample", () => "Sample data removed.")}
      />
      <ui.ActionRow
        title="Apply retention now"
        description={`Purges system emails and sign-in events older than ${ws.retention_days} days, and Recycle Bin items older than 30 days. Also runs daily.`}
        action="Purge"
        disabled={tool.isPending}
        onClick={() => runTool("purge", (r) => `Purged: ${str(r)}`)}
      />
    </ui.Stack>
  );
}

function AuditLog() {
  const ui = useSettingsUi();
  const log = useAuditLog();
  const members = useMembers();
  return (
    <ui.Section
      title="Audit log"
      description="Admin and bulk actions: settings, members, imports, exports, merges, bulk edits and privacy deletions."
      flush
    >
      <ui.Table>
        <ui.THead>
          <ui.Tr>
            <ui.Th>When</ui.Th>
            <ui.Th>Who</ui.Th>
            <ui.Th>Action</ui.Th>
            <ui.Th>Details</ui.Th>
          </ui.Tr>
        </ui.THead>
        <ui.TBody>
          {(log.data ?? []).map((a) => (
            <ui.Tr key={a.id}>
              <ui.Td className="whitespace-nowrap">
                {formatDateTime(a.created_at)}
              </ui.Td>
              <ui.Td>
                {a.actor_id
                  ? memberName(members.byId.get(a.actor_id))
                  : "System"}
              </ui.Td>
              <ui.Td className="font-mono text-xs">{a.action}</ui.Td>
              <ui.Td className="text-muted-foreground max-w-96 truncate font-mono text-xs">
                {JSON.stringify(a.details)}
              </ui.Td>
            </ui.Tr>
          ))}
          {log.data?.length === 0 ? (
            <ui.Tr>
              <ui.Td
                colSpan={4}
                className="text-muted-foreground h-24 text-center"
              >
                Nothing yet.
              </ui.Td>
            </ui.Tr>
          ) : null}
        </ui.TBody>
      </ui.Table>
    </ui.Section>
  );
}
