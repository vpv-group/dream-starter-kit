/**
 * CRM configuration metadata shared by the web UI and the MCP tools: which
 * objects each feature covers, the picklists staff edit, custom-field types,
 * record visibility levels. Pure data, no React.
 */
import type { CrmObjectKey } from "./types";

/** Fields the list view's bulk edit offers (a subset of mod_crm_bulk_update's allow list). */
export const BULK_FIELDS: Partial<Record<CrmObjectKey, string[]>> = {
  account: ["type", "industry", "rating", "ownership", "account_source"],
  contact: ["lead_source", "salutation"],
  lead: ["status", "lead_source", "rating", "industry"],
  opportunity: ["stage_name", "type", "lead_source"],
  task: ["status", "priority", "type"],
};

/**
 * Fields mod_crm_bulk_update / mod_crm_bulk_update_each accept (007, 013):
 * the database's allow list, which the MCP `crm_bulk_update` tool offers.
 */
export const BULK_UPDATE_FIELDS: Partial<Record<CrmObjectKey, string[]>> = {
  account: ["type", "industry", "rating", "ownership", "account_source"],
  contact: ["lead_source", "salutation"],
  lead: ["status", "lead_source", "rating", "industry"],
  opportunity: ["stage_name", "type", "lead_source", "forecast_category_name"],
  task: ["status", "priority", "type"],
  case: ["status", "priority", "type", "origin", "reason"],
};

/** Objects the CSV import handles. */
export const IMPORTABLE_OBJECTS: CrmObjectKey[] = [
  "account",
  "contact",
  "lead",
  "opportunity",
  "task",
];

/** Objects that can be associated with each other (mod_crm_associations). */
export const ASSOC_OBJECTS: CrmObjectKey[] = [
  "account",
  "contact",
  "lead",
  "opportunity",
];

/** Picklists staff edit in Settings → Picklists & stages. */
export interface PicklistFieldDef {
  object: CrmObjectKey;
  field: string;
  label: string;
  /** stage: probability, forecast, won/lost; status: converted; closed: closed. */
  meta?: "stage" | "status" | "closed";
}

export const PICKLIST_FIELDS: PicklistFieldDef[] = [
  {
    object: "opportunity",
    field: "stage_name",
    label: "Opportunity Stage",
    meta: "stage",
  },
  { object: "lead", field: "status", label: "Lead Status", meta: "status" },
  { object: "lead", field: "lead_source", label: "Lead Source" },
  { object: "account", field: "type", label: "Account Type" },
  { object: "account", field: "industry", label: "Industry" },
  { object: "opportunity", field: "type", label: "Opportunity Type" },
  { object: "task", field: "status", label: "Task Status" },
  { object: "task", field: "priority", label: "Task Priority" },
  { object: "account", field: "rating", label: "Account Rating" },
  { object: "case", field: "status", label: "Case Status", meta: "closed" },
  { object: "case", field: "priority", label: "Case Priority" },
  { object: "case", field: "type", label: "Case Type" },
  { object: "case", field: "origin", label: "Case Origin" },
  { object: "case", field: "reason", label: "Case Reason" },
  { object: "case", field: "labels", label: "Case Labels" },
];

/** Custom-field types (mod_crm_field_definitions.type) and their labels. */
export const CUSTOM_FIELD_TYPES = [
  ["text", "Text"],
  ["long_text", "Long text"],
  ["number", "Number"],
  ["currency", "Currency"],
  ["percent", "Percent"],
  ["date", "Date"],
  ["checkbox", "Checkbox"],
  ["picklist", "Picklist"],
  ["multi_picklist", "Multi-select picklist"],
  ["email", "Email"],
  ["phone", "Phone"],
  ["url", "URL"],
] as const;

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number][0];

/** Objects that can have custom fields. */
export const CUSTOM_FIELD_OBJECTS = [
  "account",
  "contact",
  "lead",
  "opportunity",
  "case",
  "task",
  "event",
] as const;

/** A custom field's API name from its label: `Renewal Date` → `Renewal_Date__c`. */
export function toApiName(label: string): string {
  const base = label
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "X$1");
  return `${base || "Field"}__c`;
}

/** Record visibility for reps (mod_crm_settings.visibility, read by mod_crm_can). */
export const VISIBILITY_LEVELS = [
  {
    value: "public_rw",
    label: "Public read/write",
    help: "Everyone reads and edits",
  },
  {
    value: "public_ro",
    label: "Public read only",
    help: "Everyone reads; owners edit",
  },
  {
    value: "private",
    label: "Private",
    help: "Owners, managers and admins only",
  },
] as const;

export type VisibilityLevel = (typeof VISIBILITY_LEVELS)[number]["value"];

export const VISIBILITY_OBJECTS = [
  "account",
  "contact",
  "lead",
  "opportunity",
  "case",
  "task",
  "event",
  "note",
] as const;
