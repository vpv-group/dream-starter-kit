import type { CrmObjectDef, CrmObjectKey, FieldDef, FieldType } from "./types";
import { CRM_OBJECTS, TAB_OBJECTS } from "./objects";

export * from "./types";
export * from "./meta";
export { CRM_OBJECTS, META_COLUMNS, TAB_OBJECTS, toSfApiName } from "./objects";

const BY_SLUG = new Map(Object.values(CRM_OBJECTS).map((o) => [o.slug, o]));

export function objectBySlug(slug: string): CrmObjectDef | undefined {
  return BY_SLUG.get(slug);
}

export function isCrmObjectKey(v: string): v is CrmObjectKey {
  return v in CRM_OBJECTS;
}

export function recordHref(object: CrmObjectKey, id: string): string {
  return `/a/crm/${CRM_OBJECTS[object].slug}/${id}`;
}

export function listHref(object: CrmObjectKey): string {
  return `/a/crm/${CRM_OBJECTS[object].slug}`;
}

/** A row of mod_crm_field_definitions (custom fields, M2). */
export interface CustomFieldDefinition {
  object: string;
  api_name: string;
  label: string;
  type: string;
  required: boolean;
  help_text: string | null;
  section: string;
  picklist_values: unknown;
  show_in_list: boolean;
  sort_order: number;
  is_active: boolean;
  hubspot_property: string | null;
}

const CUSTOM_TYPES: Record<string, FieldType> = {
  text: "text",
  long_text: "long_text",
  number: "number",
  currency: "currency",
  percent: "percent",
  date: "date",
  checkbox: "checkbox",
  picklist: "picklist",
  multi_picklist: "multi_picklist",
  email: "email",
  phone: "phone",
  url: "url",
};

/** Standard fields + the workspace's active custom fields for one object. */
export function mergeCustomFields(
  object: CrmObjectKey,
  defs: readonly CustomFieldDefinition[],
): FieldDef[] {
  const base = [...CRM_OBJECTS[object].fields];
  const custom = defs
    .filter((d) => d.object === object && d.is_active)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map<FieldDef>((d) => ({
      column: d.api_name,
      sfApiName: d.api_name,
      label: d.label,
      type: CUSTOM_TYPES[d.type] ?? "text",
      required: d.required,
      section: d.section,
      listColumn: d.show_in_list,
      helpText: d.help_text ?? undefined,
      hubspot: d.hubspot_property ?? undefined,
      options: Array.isArray(d.picklist_values)
        ? d.picklist_values.filter((v): v is string => typeof v === "string")
        : undefined,
      custom: true,
    }));
  return [...base, ...custom];
}

/** Sections in display order, including any custom-field sections. */
export function sectionsFor(
  object: CrmObjectKey,
  fields: readonly FieldDef[],
): string[] {
  const order = [...CRM_OBJECTS[object].sections];
  for (const fd of fields)
    if (!order.includes(fd.section)) order.splice(-1, 0, fd.section);
  return order;
}

/** Fields shown in the compact create form. */
export function quickCreateFields(fields: readonly FieldDef[]): FieldDef[] {
  return fields.filter(
    (fd) => !fd.readOnly && (fd.quickCreate === true || fd.required === true),
  );
}

/** Editable fields (forms, imports, the public API). */
export function editableFields(fields: readonly FieldDef[]): FieldDef[] {
  return fields.filter((fd) => !fd.readOnly);
}

export function defaultListColumns(object: CrmObjectKey): string[] {
  return CRM_OBJECTS[object].fields
    .filter((fd) => fd.listColumn)
    .map((fd) => fd.column);
}

export function tabObjects(): CrmObjectDef[] {
  return TAB_OBJECTS.map((k) => CRM_OBJECTS[k]);
}
