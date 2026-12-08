/**
 * Field registry types. The registry (objects.ts) is the single source of
 * truth for standard fields: forms, list columns, filters, record pages,
 * import/export mappings, reports, the public API and connectors all read
 * it. Custom fields (`mod_crm_field_definitions`) are merged in at runtime
 * (see `mergeCustomFields`).
 */

export type CrmObjectKey =
  | "account"
  | "contact"
  | "lead"
  | "opportunity"
  | "case"
  | "task"
  | "event"
  | "note";

export type FieldType =
  | "text"
  | "long_text"
  | "email"
  | "phone"
  | "url"
  | "number"
  | "currency"
  | "percent"
  | "date"
  | "datetime"
  | "checkbox"
  | "picklist"
  | "multi_picklist"
  | "lookup"
  | "user";

export interface FieldDef {
  /** Column in the `mod_crm_*` table (or `X__c` key in custom_fields). */
  column: string;
  /** Salesforce API name (`AnnualRevenue`, `WhoId`, `Industry__c`). */
  sfApiName: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Target object of a lookup. */
  lookup?: CrmObjectKey;
  /** Values come from mod_crm_picklist_values (object, field). */
  picklistField?: string;
  /** Free text with picklist suggestions (Salesforce combobox). */
  suggestions?: readonly string[];
  /** Set by the system; never editable in forms. */
  readOnly?: boolean;
  /** Form/record-page section. */
  section: string;
  /** Shown in the compact (create) form by default. */
  quickCreate?: boolean;
  /** Default list-view column. */
  listColumn?: boolean;
  /** Shown in the record page's highlights panel. */
  highlight?: boolean;
  /** Max length for text fields. */
  maxLength?: number;
  /** HubSpot property for connectors (undefined = no HubSpot home). */
  hubspot?: string;
  /** Address group (fields sharing a group render as one address). */
  addressGroup?: string;
  /** Custom field (from mod_crm_field_definitions). */
  custom?: boolean;
  helpText?: string;
  /** Picklist values for custom picklists (standard ones come from the DB). */
  options?: readonly string[];
}

export interface CrmObjectDef {
  key: CrmObjectKey;
  /** URL segment: /a/crm/<slug>. */
  slug: string;
  table: string;
  label: string;
  plural: string;
  /** Salesforce object API name. */
  sfObject: string;
  /** HubSpot object type (undefined = Dream-only for HubSpot). */
  hubspotObject?: string;
  /** Column holding the record's display title. */
  titleField: string;
  /** Secondary line shown under the title in lists, search and pickers. */
  subtitleFields: readonly string[];
  /** Has an owner + appears in "My …" list views. */
  owned: boolean;
  /** Supports the stage path (opportunity) / status path (lead). */
  pathField?: string;
  icon: string;
  fields: readonly FieldDef[];
  sections: readonly string[];
}
