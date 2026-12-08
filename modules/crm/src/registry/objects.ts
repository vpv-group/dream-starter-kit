import type { CrmObjectDef, CrmObjectKey, FieldDef, FieldType } from "./types";

/** `annual_revenue` → `AnnualRevenue` (Salesforce API name convention). */
export function toSfApiName(column: string): string {
  return column
    .split("_")
    .map((p) => (p ? p[0]?.toUpperCase() + p.slice(1) : p))
    .join("");
}

type Opts = Omit<Partial<FieldDef>, "column" | "label" | "type">;

/** Field builder: Salesforce API name defaults to PascalCase(column). */
function f(
  column: string,
  label: string,
  type: FieldType,
  section: string,
  opts: Opts = {},
): FieldDef {
  return {
    column,
    label,
    type,
    section,
    sfApiName: opts.sfApiName ?? toSfApiName(column),
    ...opts,
  };
}

function address(
  prefix: string,
  label: string,
  section: string,
  hubspot: boolean,
  sfPrefix = toSfApiName(prefix),
): FieldDef[] {
  const p = prefix ? `${prefix}_` : "";
  const parts: [string, string, string, string][] = [
    ["street", "Street", "Street", "address"],
    ["city", "City", "City", "city"],
    ["state", "State/Province", "State", "state"],
    ["postal_code", "Zip/Postal Code", "PostalCode", "zip"],
    ["country", "Country", "Country", "country"],
  ];
  return parts.map(([col, l, sf, hs]) =>
    f(
      `${p}${col}`,
      `${label} ${l}`.trim(),
      col === "street" ? "long_text" : "text",
      section,
      {
        sfApiName: `${sfPrefix}${sf}`,
        addressGroup: prefix || "address",
        hubspot: hubspot ? hs : undefined,
      },
    ),
  );
}

const SYSTEM = "System Information";
const owner = (hubspot = true) =>
  f("owner_id", "Owner", "user", SYSTEM, {
    sfApiName: "OwnerId",
    hubspot: hubspot ? "hubspot_owner_id" : undefined,
    listColumn: true,
  });
const createdAt = f("created_at", "Created Date", "datetime", SYSTEM, {
  sfApiName: "CreatedDate",
  readOnly: true,
});
const createdBy = f("created_by", "Created By", "user", SYSTEM, {
  sfApiName: "CreatedById",
  readOnly: true,
});
const updatedAt = f("updated_at", "Last Modified Date", "datetime", SYSTEM, {
  sfApiName: "LastModifiedDate",
  readOnly: true,
});
const updatedBy = f("updated_by", "Last Modified By", "user", SYSTEM, {
  sfApiName: "LastModifiedById",
  readOnly: true,
});
const system = [createdBy, createdAt, updatedBy, updatedAt];

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

const ACC = "Account Information";
const ACC_ADDR = "Address Information";
const DESC = "Description Information";

const account: CrmObjectDef = {
  key: "account",
  slug: "accounts",
  table: "mod_crm_accounts",
  label: "Account",
  plural: "Accounts",
  sfObject: "Account",
  hubspotObject: "companies",
  titleField: "name",
  subtitleFields: ["type", "billing_city"],
  owned: true,
  icon: "IconBuilding",
  sections: [ACC, ACC_ADDR, DESC, "Customer", SYSTEM],
  fields: [
    f("name", "Account Name", "text", ACC, {
      required: true,
      maxLength: 255,
      quickCreate: true,
      listColumn: true,
      hubspot: "name",
    }),
    owner(),
    f("parent_id", "Parent Account", "lookup", ACC, { lookup: "account" }),
    f("account_number", "Account Number", "text", ACC, { maxLength: 40 }),
    f("site", "Account Site", "text", ACC, { maxLength: 80 }),
    f("type", "Type", "picklist", ACC, {
      picklistField: "type",
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "type",
    }),
    f("industry", "Industry", "picklist", ACC, {
      picklistField: "industry",
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "industry",
    }),
    f("rating", "Rating", "picklist", ACC, { picklistField: "rating" }),
    f("ownership", "Ownership", "picklist", ACC, {
      picklistField: "ownership",
    }),
    f("account_source", "Account Source", "picklist", ACC, {
      picklistField: "account_source",
    }),
    f("annual_revenue", "Annual Revenue", "currency", ACC, {
      hubspot: "annualrevenue",
      highlight: true,
    }),
    f("number_of_employees", "Employees", "number", ACC, {
      hubspot: "numberofemployees",
    }),
    f("phone", "Phone", "phone", ACC, {
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "phone",
    }),
    f("fax", "Fax", "phone", ACC),
    f("website", "Website", "url", ACC, {
      quickCreate: true,
      highlight: true,
      hubspot: "website",
    }),
    f("ticker_symbol", "Ticker Symbol", "text", ACC, { maxLength: 20 }),
    f("sic", "SIC Code", "text", ACC, { maxLength: 20 }),
    f("sic_desc", "SIC Description", "text", ACC, { maxLength: 80 }),
    ...address("billing", "Billing", ACC_ADDR, true).map((f) =>
      f.column === "billing_city" ? { ...f, listColumn: true } : f,
    ),
    ...address("shipping", "Shipping", ACC_ADDR, false),
    f("description", "Description", "long_text", DESC, {
      hubspot: "description",
    }),
    f("billing_plan", "Plan", "text", "Customer", {
      readOnly: true,
      sfApiName: "Plan__c",
    }),
    f("billing_status", "Subscription Status", "text", "Customer", {
      readOnly: true,
      sfApiName: "Subscription_Status__c",
    }),
    f("billing_mrr", "MRR", "currency", "Customer", {
      readOnly: true,
      sfApiName: "MRR__c",
    }),
    f("billing_since", "Customer Since", "datetime", "Customer", {
      readOnly: true,
      sfApiName: "Customer_Since__c",
    }),
    ...system,
  ],
};

// ---------------------------------------------------------------------------
// Contact
// ---------------------------------------------------------------------------

const CON = "Contact Information";
const CON_ADDR = "Address Information";
const CON_MORE = "Additional Information";

const contact: CrmObjectDef = {
  key: "contact",
  slug: "contacts",
  table: "mod_crm_contacts",
  label: "Contact",
  plural: "Contacts",
  sfObject: "Contact",
  hubspotObject: "contacts",
  titleField: "name",
  subtitleFields: ["title", "email"],
  owned: true,
  icon: "IconUser",
  sections: [CON, CON_ADDR, CON_MORE, DESC, "Product", SYSTEM],
  fields: [
    f("name", "Name", "text", CON, { readOnly: true, listColumn: true }),
    f("salutation", "Salutation", "picklist", CON, {
      picklistField: "salutation",
      hubspot: "salutation",
    }),
    f("first_name", "First Name", "text", CON, {
      maxLength: 40,
      quickCreate: true,
      hubspot: "firstname",
    }),
    f("middle_name", "Middle Name", "text", CON, { maxLength: 40 }),
    f("last_name", "Last Name", "text", CON, {
      required: true,
      maxLength: 80,
      quickCreate: true,
      hubspot: "lastname",
    }),
    f("suffix", "Suffix", "text", CON, { maxLength: 40 }),
    owner(),
    f("account_id", "Account Name", "lookup", CON, {
      lookup: "account",
      quickCreate: true,
      listColumn: true,
      highlight: true,
    }),
    f("title", "Title", "text", CON, {
      maxLength: 128,
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "jobtitle",
    }),
    f("department", "Department", "text", CON, { maxLength: 80 }),
    f("reports_to_id", "Reports To", "lookup", CON, { lookup: "contact" }),
    f("email", "Email", "email", CON, {
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "email",
    }),
    f("phone", "Phone", "phone", CON, {
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "phone",
    }),
    f("mobile_phone", "Mobile", "phone", CON, { hubspot: "mobilephone" }),
    f("home_phone", "Home Phone", "phone", CON),
    f("other_phone", "Other Phone", "phone", CON),
    f("fax", "Fax", "phone", CON, { hubspot: "fax" }),
    f("assistant_name", "Assistant", "text", CON_MORE, { maxLength: 40 }),
    f("assistant_phone", "Asst. Phone", "phone", CON_MORE),
    f("birthdate", "Birthdate", "date", CON_MORE, { hubspot: "date_of_birth" }),
    f("lead_source", "Lead Source", "picklist", CON, {
      picklistField: "lead_source",
    }),
    f("gender_identity", "Gender Identity", "text", CON_MORE),
    f("pronouns", "Pronouns", "text", CON_MORE),
    f("do_not_call", "Do Not Call", "checkbox", CON_MORE),
    f("has_opted_out_of_email", "Email Opt Out", "checkbox", CON_MORE),
    f("has_opted_out_of_fax", "Fax Opt Out", "checkbox", CON_MORE),
    f("email_bounced_date", "Email Bounced Date", "datetime", CON_MORE, {
      readOnly: true,
    }),
    f("email_bounced_reason", "Email Bounced Reason", "text", CON_MORE, {
      readOnly: true,
    }),
    ...address("mailing", "Mailing", CON_ADDR, true),
    ...address("other", "Other", CON_ADDR, false),
    f("description", "Description", "long_text", DESC, {
      hubspot: "description",
    }),
    f("signed_up_at", "Signed Up", "datetime", "Product", {
      readOnly: true,
      sfApiName: "Signed_Up__c",
      highlight: true,
    }),
    f("last_active_at", "Last Active", "datetime", "Product", {
      readOnly: true,
      sfApiName: "Last_Active__c",
      highlight: true,
    }),
    f("account_deleted", "Product Account Deleted", "checkbox", "Product", {
      readOnly: true,
      sfApiName: "Product_Account_Deleted__c",
    }),
    f("billing_plan", "Plan", "text", "Product", {
      readOnly: true,
      sfApiName: "Plan__c",
    }),
    f("billing_status", "Subscription Status", "text", "Product", {
      readOnly: true,
      sfApiName: "Subscription_Status__c",
    }),
    f("billing_mrr", "MRR", "currency", "Product", {
      readOnly: true,
      sfApiName: "MRR__c",
    }),
    f("billing_since", "Customer Since", "datetime", "Product", {
      readOnly: true,
      sfApiName: "Customer_Since__c",
    }),
    ...system,
  ],
};

// ---------------------------------------------------------------------------
// Lead
// ---------------------------------------------------------------------------

const LEAD = "Lead Information";
const LEAD_ADDR = "Address Information";
const LEAD_MORE = "Additional Information";

const lead: CrmObjectDef = {
  key: "lead",
  slug: "leads",
  table: "mod_crm_leads",
  label: "Lead",
  plural: "Leads",
  sfObject: "Lead",
  hubspotObject: "contacts",
  titleField: "name",
  subtitleFields: ["company", "lead_source"],
  owned: true,
  pathField: "status",
  icon: "IconUserPlus",
  sections: [LEAD, LEAD_ADDR, LEAD_MORE, DESC, SYSTEM],
  fields: [
    f("name", "Name", "text", LEAD, { readOnly: true, listColumn: true }),
    f("salutation", "Salutation", "picklist", LEAD, {
      picklistField: "salutation",
      hubspot: "salutation",
    }),
    f("first_name", "First Name", "text", LEAD, {
      maxLength: 40,
      quickCreate: true,
      hubspot: "firstname",
    }),
    f("middle_name", "Middle Name", "text", LEAD, { maxLength: 40 }),
    f("last_name", "Last Name", "text", LEAD, {
      required: true,
      maxLength: 80,
      quickCreate: true,
      hubspot: "lastname",
    }),
    f("suffix", "Suffix", "text", LEAD, { maxLength: 40 }),
    f("company", "Company", "text", LEAD, {
      required: true,
      maxLength: 255,
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "company",
    }),
    f("title", "Title", "text", LEAD, {
      maxLength: 128,
      quickCreate: true,
      hubspot: "jobtitle",
    }),
    f("status", "Lead Status", "picklist", LEAD, {
      required: true,
      picklistField: "status",
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "hs_lead_status",
    }),
    owner(),
    f("lead_source", "Lead Source", "picklist", LEAD, {
      picklistField: "lead_source",
      quickCreate: true,
      listColumn: true,
    }),
    f("email", "Email", "email", LEAD, {
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "email",
    }),
    f("phone", "Phone", "phone", LEAD, {
      quickCreate: true,
      highlight: true,
      hubspot: "phone",
    }),
    f("mobile_phone", "Mobile", "phone", LEAD, { hubspot: "mobilephone" }),
    f("fax", "Fax", "phone", LEAD, { hubspot: "fax" }),
    f("website", "Website", "url", LEAD, { hubspot: "website" }),
    f("industry", "Industry", "picklist", LEAD_MORE, {
      picklistField: "industry",
      hubspot: "industry",
    }),
    f("rating", "Rating", "picklist", LEAD_MORE, { picklistField: "rating" }),
    f("annual_revenue", "Annual Revenue", "currency", LEAD_MORE, {
      hubspot: "annualrevenue",
    }),
    f("number_of_employees", "No. of Employees", "number", LEAD_MORE, {
      hubspot: "numberofemployees",
    }),
    f("gender_identity", "Gender Identity", "text", LEAD_MORE),
    f("pronouns", "Pronouns", "text", LEAD_MORE),
    f("has_opted_out_of_email", "Email Opt Out", "checkbox", LEAD_MORE),
    f("has_opted_out_of_fax", "Fax Opt Out", "checkbox", LEAD_MORE),
    f("is_unread_by_owner", "Unread By Owner", "checkbox", LEAD_MORE, {
      readOnly: true,
    }),
    f("email_bounced_date", "Email Bounced Date", "datetime", LEAD_MORE, {
      readOnly: true,
    }),
    f("email_bounced_reason", "Email Bounced Reason", "text", LEAD_MORE, {
      readOnly: true,
    }),
    ...address("", "", LEAD_ADDR, true, ""),
    f("description", "Description", "long_text", DESC),
    f("is_converted", "Converted", "checkbox", SYSTEM, { readOnly: true }),
    f("converted_date", "Converted Date", "date", SYSTEM, { readOnly: true }),
    f("converted_account_id", "Converted Account", "lookup", SYSTEM, {
      lookup: "account",
      readOnly: true,
    }),
    f("converted_contact_id", "Converted Contact", "lookup", SYSTEM, {
      lookup: "contact",
      readOnly: true,
    }),
    f("converted_opportunity_id", "Converted Opportunity", "lookup", SYSTEM, {
      lookup: "opportunity",
      readOnly: true,
    }),
    ...system,
  ],
};

// ---------------------------------------------------------------------------
// Opportunity
// ---------------------------------------------------------------------------

const OPP = "Opportunity Information";

const opportunity: CrmObjectDef = {
  key: "opportunity",
  slug: "opportunities",
  table: "mod_crm_opportunities",
  label: "Opportunity",
  plural: "Opportunities",
  sfObject: "Opportunity",
  hubspotObject: "deals",
  titleField: "name",
  subtitleFields: ["amount", "close_date"],
  owned: true,
  pathField: "stage_name",
  icon: "IconTargetArrow",
  sections: [OPP, DESC, SYSTEM],
  fields: [
    f("name", "Opportunity Name", "text", OPP, {
      required: true,
      maxLength: 120,
      quickCreate: true,
      listColumn: true,
      hubspot: "dealname",
    }),
    owner(),
    f("account_id", "Account Name", "lookup", OPP, {
      lookup: "account",
      quickCreate: true,
      listColumn: true,
      highlight: true,
    }),
    f("contact_id", "Primary Contact", "lookup", OPP, {
      lookup: "contact",
      sfApiName: "ContactId",
    }),
    f("amount", "Amount", "currency", OPP, {
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "amount",
    }),
    f("close_date", "Close Date", "date", OPP, {
      required: true,
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "closedate",
    }),
    f("stage_name", "Stage", "picklist", OPP, {
      required: true,
      picklistField: "stage_name",
      quickCreate: true,
      listColumn: true,
      hubspot: "dealstage",
    }),
    f("probability", "Probability (%)", "percent", OPP, { highlight: true }),
    f("forecast_category_name", "Forecast Category", "picklist", OPP, {
      readOnly: true,
    }),
    f("type", "Type", "picklist", OPP, {
      picklistField: "type",
      hubspot: "dealtype",
    }),
    f("lead_source", "Lead Source", "picklist", OPP, {
      picklistField: "lead_source",
    }),
    f("next_step", "Next Step", "text", OPP, {
      maxLength: 255,
      hubspot: "hs_next_step",
    }),
    f("is_private", "Private", "checkbox", OPP),
    f("total_opportunity_quantity", "Quantity", "number", OPP),
    f("expected_revenue", "Expected Revenue", "currency", OPP, {
      readOnly: true,
    }),
    f("is_closed", "Closed", "checkbox", SYSTEM, { readOnly: true }),
    f("is_won", "Won", "checkbox", SYSTEM, { readOnly: true }),
    f("last_stage_change_date", "Last Stage Change Date", "datetime", SYSTEM, {
      readOnly: true,
    }),
    f("push_count", "Push Count", "number", SYSTEM, { readOnly: true }),
    f("description", "Description", "long_text", DESC, {
      hubspot: "description",
    }),
    ...system,
  ],
};

// ---------------------------------------------------------------------------
// Case (support tickets; the client portal is its customer-facing side)
// ---------------------------------------------------------------------------

const CASE = "Case Information";
const CASE_WEB = "Web Information";
const CASE_DESC = "Description Information";

const supportCase: CrmObjectDef = {
  key: "case",
  slug: "cases",
  table: "mod_crm_cases",
  label: "Case",
  plural: "Cases",
  sfObject: "Case",
  hubspotObject: "tickets",
  titleField: "subject",
  subtitleFields: ["case_number", "status"],
  owned: true,
  pathField: "status",
  icon: "IconLifebuoy",
  sections: [CASE, CASE_WEB, CASE_DESC, SYSTEM],
  fields: [
    f("case_number", "Case Number", "text", CASE, {
      readOnly: true,
      listColumn: true,
      highlight: true,
      hubspot: "hs_ticket_id",
    }),
    f("subject", "Subject", "text", CASE_DESC, {
      required: true,
      maxLength: 255,
      quickCreate: true,
      listColumn: true,
      hubspot: "subject",
    }),
    f("status", "Status", "picklist", CASE, {
      required: true,
      picklistField: "status",
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "hs_pipeline_stage",
    }),
    f("priority", "Priority", "picklist", CASE, {
      picklistField: "priority",
      quickCreate: true,
      listColumn: true,
      highlight: true,
      hubspot: "hs_ticket_priority",
    }),
    owner(),
    f("contact_id", "Contact Name", "lookup", CASE, {
      lookup: "contact",
      quickCreate: true,
      listColumn: true,
    }),
    f("account_id", "Account Name", "lookup", CASE, {
      lookup: "account",
      listColumn: true,
    }),
    // Dream (1.4): the deal or engagement the case is about; must belong to
    // the case's Account.
    f("opportunity_id", "Opportunity", "lookup", CASE, {
      lookup: "opportunity",
      sfApiName: "Opportunity__c",
    }),
    f("type", "Type", "picklist", CASE, {
      picklistField: "type",
      quickCreate: true,
      hubspot: "hs_ticket_category",
    }),
    f("labels", "Labels", "multi_picklist", CASE, {
      sfApiName: "Labels__c",
      picklistField: "labels",
    }),
    f("origin", "Case Origin", "picklist", CASE, {
      picklistField: "origin",
      hubspot: "source_type",
    }),
    f("reason", "Case Reason", "picklist", CASE, { picklistField: "reason" }),
    f("parent_id", "Parent Case", "lookup", CASE, { lookup: "case" }),
    f("is_escalated", "Escalated", "checkbox", CASE),
    f("supplied_name", "Web Name", "text", CASE_WEB, { maxLength: 80 }),
    f("supplied_email", "Web Email", "email", CASE_WEB),
    f("supplied_phone", "Web Phone", "phone", CASE_WEB),
    f("supplied_company", "Web Company", "text", CASE_WEB, { maxLength: 80 }),
    f("description", "Description", "long_text", CASE_DESC, {
      quickCreate: true,
      hubspot: "content",
    }),
    f("is_closed", "Closed", "checkbox", SYSTEM, { readOnly: true }),
    f("closed_date", "Date/Time Closed", "datetime", SYSTEM, {
      readOnly: true,
      hubspot: "closed_date",
    }),
    f("is_closed_on_create", "Closed When Created", "checkbox", SYSTEM, {
      readOnly: true,
    }),
    ...system,
  ],
};

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------

const TASK = "Task Information";
const REL = "Related To";
const who = [
  f("contact_id", "Contact", "lookup", REL, {
    lookup: "contact",
    sfApiName: "WhoId",
    quickCreate: true,
    listColumn: true,
  }),
  f("lead_id", "Lead", "lookup", REL, { lookup: "lead", sfApiName: "WhoId" }),
];
const what = [
  f("account_id", "Account", "lookup", REL, {
    lookup: "account",
    sfApiName: "WhatId",
    quickCreate: true,
  }),
  f("opportunity_id", "Opportunity", "lookup", REL, {
    lookup: "opportunity",
    sfApiName: "WhatId",
  }),
];

const task: CrmObjectDef = {
  key: "task",
  slug: "tasks",
  table: "mod_crm_tasks",
  label: "Task",
  plural: "Tasks",
  sfObject: "Task",
  hubspotObject: "tasks",
  titleField: "subject",
  subtitleFields: ["activity_date", "status"],
  owned: true,
  icon: "IconCircleCheck",
  sections: [TASK, REL, SYSTEM],
  fields: [
    f("subject", "Subject", "text", TASK, {
      required: true,
      maxLength: 255,
      quickCreate: true,
      listColumn: true,
      suggestions: ["Call", "Email", "Send Letter", "Send Quote", "Other"],
      hubspot: "hs_task_subject",
    }),
    f("activity_date", "Due Date", "date", TASK, {
      quickCreate: true,
      listColumn: true,
      hubspot: "hs_timestamp",
    }),
    f("status", "Status", "picklist", TASK, {
      required: true,
      picklistField: "status",
      quickCreate: true,
      listColumn: true,
      hubspot: "hs_task_status",
    }),
    f("priority", "Priority", "picklist", TASK, {
      required: true,
      picklistField: "priority",
      quickCreate: true,
      listColumn: true,
      hubspot: "hs_task_priority",
    }),
    // The client owes this task (its Contact is the client); implies
    // visible_to_client (011_client_tasks.sql, docs/CONNECTORS.md §4).
    f("assigned_to_client", "Assigned to Client", "checkbox", TASK, {
      sfApiName: "Assigned_to_Client__c",
      quickCreate: true,
      listColumn: true,
    }),
    // Customer-facing modules (the client portal) may show this task.
    f("visible_to_client", "Visible to Client", "checkbox", TASK, {
      sfApiName: "Visible_to_Client__c",
      quickCreate: true,
    }),
    owner(),
    f("type", "Type", "picklist", TASK, {
      picklistField: "type",
      hubspot: "hs_task_type",
    }),
    f("description", "Comments", "long_text", TASK, {
      hubspot: "hs_task_body",
    }),
    f("task_subtype", "Task Subtype", "picklist", TASK, { readOnly: true }),
    f("is_closed", "Closed", "checkbox", SYSTEM, { readOnly: true }),
    f("is_high_priority", "High Priority", "checkbox", SYSTEM, {
      readOnly: true,
    }),
    f("completed_date_time", "Completed Date/Time", "datetime", SYSTEM, {
      readOnly: true,
    }),
    f("call_type", "Call Type", "picklist", TASK, {
      options: ["Inbound", "Internal", "Outbound"],
    }),
    f("call_duration_in_seconds", "Call Duration", "number", TASK),
    f("call_disposition", "Call Result", "text", TASK),
    f("call_object", "Call Object Identifier", "text", TASK),
    f("is_reminder_set", "Reminder Set", "checkbox", TASK),
    f("reminder_date_time", "Reminder Date/Time", "datetime", TASK, {
      hubspot: "hs_task_reminders",
    }),
    ...who,
    ...what,
    ...system,
  ],
};

const EVT = "Calendar Details";

const event: CrmObjectDef = {
  key: "event",
  slug: "events",
  table: "mod_crm_events",
  label: "Event",
  plural: "Events",
  sfObject: "Event",
  hubspotObject: "meetings",
  titleField: "subject",
  subtitleFields: ["start_date_time", "location"],
  owned: true,
  icon: "IconCalendarEvent",
  sections: [EVT, REL, SYSTEM],
  fields: [
    f("subject", "Subject", "text", EVT, {
      required: true,
      maxLength: 255,
      quickCreate: true,
      listColumn: true,
      suggestions: ["Call", "Email", "Meeting", "Send Letter/Quote", "Other"],
      hubspot: "hs_meeting_title",
    }),
    f("start_date_time", "Start", "datetime", EVT, {
      required: true,
      quickCreate: true,
      listColumn: true,
      hubspot: "hs_meeting_start_time",
    }),
    f("end_date_time", "End", "datetime", EVT, {
      required: true,
      quickCreate: true,
      listColumn: true,
      hubspot: "hs_meeting_end_time",
    }),
    f("is_all_day_event", "All-Day Event", "checkbox", EVT),
    f("location", "Location", "text", EVT, {
      maxLength: 255,
      quickCreate: true,
      listColumn: true,
      hubspot: "hs_meeting_location",
    }),
    owner(),
    f("description", "Description", "long_text", EVT, {
      hubspot: "hs_meeting_body",
    }),
    f("show_as", "Show Time As", "picklist", EVT, {
      options: ["Busy", "OutOfOffice", "Free"],
    }),
    f("is_private", "Private", "checkbox", EVT),
    f("type", "Type", "picklist", EVT, {
      options: ["Call", "Email", "Meeting", "Other"],
    }),
    f("is_reminder_set", "Reminder Set", "checkbox", EVT),
    f("reminder_date_time", "Reminder Date/Time", "datetime", EVT),
    f("duration_in_minutes", "Duration", "number", SYSTEM, { readOnly: true }),
    f("activity_date", "Due Date Only", "date", SYSTEM, { readOnly: true }),
    f("activity_date_time", "Due Date Time", "datetime", SYSTEM, {
      readOnly: true,
    }),
    f("event_subtype", "Event Subtype", "text", SYSTEM, { readOnly: true }),
    f("recurrence_pattern_text", "Recurrence", "text", SYSTEM, {
      readOnly: true,
    }),
    ...who,
    ...what,
    ...system,
  ],
};

const NOTE = "Note";

const note: CrmObjectDef = {
  key: "note",
  slug: "notes",
  table: "mod_crm_notes",
  label: "Note",
  plural: "Notes",
  sfObject: "Note",
  hubspotObject: "notes",
  titleField: "title",
  subtitleFields: ["created_at"],
  owned: true,
  icon: "IconNotes",
  sections: [NOTE, REL, SYSTEM],
  fields: [
    f("title", "Title", "text", NOTE, {
      required: true,
      maxLength: 255,
      quickCreate: true,
      listColumn: true,
    }),
    f("body", "Body", "long_text", NOTE, {
      quickCreate: true,
      hubspot: "hs_note_body",
    }),
    owner(),
    f("contact_id", "Contact", "lookup", REL, {
      lookup: "contact",
      sfApiName: "ParentId",
    }),
    f("lead_id", "Lead", "lookup", REL, {
      lookup: "lead",
      sfApiName: "ParentId",
    }),
    f("account_id", "Account", "lookup", REL, {
      lookup: "account",
      sfApiName: "ParentId",
    }),
    f("opportunity_id", "Opportunity", "lookup", REL, {
      lookup: "opportunity",
      sfApiName: "ParentId",
    }),
    ...system,
  ],
};

export const CRM_OBJECTS: Record<CrmObjectKey, CrmObjectDef> = {
  account,
  contact,
  lead,
  opportunity,
  case: supportCase,
  task,
  event,
  note,
};

/** Objects with list views/tabs, in default tab order. */
export const TAB_OBJECTS: readonly CrmObjectKey[] = [
  "lead",
  "account",
  "contact",
  "opportunity",
  "case",
  "task",
];

/** Columns every record table has that the registry doesn't expose as fields. */
export const META_COLUMNS = [
  "id",
  "scope_id",
  "org_id",
  "user_id",
  "deleted_at",
  "is_sample",
  "custom_fields",
  "sync_locked_fields",
  "source",
  "linked_user_id",
  "linked_org_id",
  "pipeline_id",
  "person_contact_id",
  "is_person_account",
  "has_opportunity_line_item",
  "reminder_sent_at",
] as const;
