import { defineModule } from "@acme/mod-kit";

/**
 * Dream CRM — a Salesforce-compatible CRM on the kit's workspaces.
 *
 * Each workspace has its own CRM (Teams/Both mode), and every user has a
 * personal CRM (Individuals mode, or no workspace); both are created on
 * first visit. Staff mark one CRM as the operator CRM: product sign-ups flow
 * into it as Contacts and their workspaces as Accounts through triggers on
 * the kit tables declared in `database.triggersOn`; auth emails and
 * notifications show on each person's timeline. Notification fan-out
 * uses the notifications module's SQL contract (requires + database.dml).
 * Billing data is read only when the billing module is installed.
 *
 * Sibling modules (connectors, the client portal) build on the contracts in
 * docs/CONNECTORS.md: customer identity, record links, case comments.
 *
 * Docs: README.md, docs/FIELDS.md, docs/CONNECTORS.md, docs/PARTNERS.md,
 * docs/UPGRADE.md.
 */
export default defineModule({
  slug: "crm",
  name: "CRM",
  version: "1.7.1",
  kitCompat: ">=2.16.0 <3",
  description:
    "Salesforce-compatible CRM: accounts, contacts, leads, opportunities, cases, activities.",
  requires: ["notifications"],
  // Who may use the CRM: mod_crm_access_ok() (006_access.sql, 014_partners)
  // — staff only by default, plus Partner users while Partners are on
  // (docs/PARTNERS.md). The kit hides the menu entry and redirects the pages
  // for users it denies; RLS enforces the same rule on the data. What each
  // person may do is set in /admin → Settings → Roles & Permissions (the
  // crm.* keys this module registers).
  access: { check: "mod_crm_access_ok" },
  // Settings live on the CRM's page in /admin (Modules → CRM):
  // ./admin exports AdminSettings.
  admin: { settingsComponent: true },
  nav: {
    // A collapsible group in the web sidebar (kit ≥ 2.5): the CRM row opens
    // and closes the object list; CRM Home stays in the CRM's own tab bar.
    // Each child is its own nav item that staff can rename, reorder or hide.
    // Staff only by default (the submenu follows its row); staff can open it
    // to everyone in /admin → Navigation.
    web: [
      {
        title: "CRM",
        href: "/a/crm",
        icon: "IconBriefcase",
        order: 20,
        audience: "staff",
        children: [
          { title: "Leads", href: "/a/crm/leads" },
          { title: "Accounts", href: "/a/crm/accounts" },
          { title: "Contacts", href: "/a/crm/contacts" },
          { title: "Opportunities", href: "/a/crm/opportunities" },
          { title: "Cases", href: "/a/crm/cases" },
          { title: "Tasks", href: "/a/crm/tasks" },
        ],
      },
      // Partner users (kit ≥ 2.16): their home — assigned accounts and
      // contacts, links to the lists, and (for the Partner owner) Team &
      // access. Hidden while Partners are off (the page 404s).
      {
        title: "Partner",
        href: "/a/crm/partner",
        icon: "IconUsersGroup",
        order: 19,
        audience: "partners",
      },
    ],
    native: [
      {
        title: "CRM",
        href: "/a/crm",
        icon: "IconBriefcase",
        order: 20,
        audience: "staff",
      },
    ],
  },
  routes: {
    web: [
      { path: "", component: "CrmPage" },
      { path: "settings", component: "CrmSettingsPage" },
      { path: "import", component: "CrmImportPage" },
      { path: "partner", component: "CrmPartnerPage" },
      { path: "[object]", component: "CrmListPage" },
      { path: "[object]/[id]", component: "CrmRecordPage" },
    ],
    native: [
      { path: "", component: "CrmScreen" },
      { path: "[object]/index", component: "CrmListScreen" },
      { path: "[object]/[id]", component: "CrmRecordScreen" },
    ],
  },
  widgets: { web: "CrmWidget", native: "CrmWidget" },
  // `mcp`: the crm_* tools on /mcp (src/server/mcp), run as the caller.
  server: { routes: true, publicRoutes: true, mcp: true },
  database: {
    tables: [
      "mod_crm_settings",
      "mod_crm_site",
      "mod_crm_partner_assignments",
      "mod_crm_partner_member_limits",
      "mod_crm_member_roles",
      "mod_crm_pipelines",
      "mod_crm_picklist_values",
      "mod_crm_field_definitions",
      "mod_crm_accounts",
      "mod_crm_contacts",
      "mod_crm_leads",
      "mod_crm_opportunities",
      "mod_crm_cases",
      "mod_crm_case_comments",
      "mod_crm_tasks",
      "mod_crm_events",
      "mod_crm_notes",
      "mod_crm_email_messages",
      "mod_crm_activity_relations",
      "mod_crm_associations",
      "mod_crm_activity_events",
      "mod_crm_field_history",
      "mod_crm_recent_items",
      "mod_crm_list_views",
      "mod_crm_reports",
      "mod_crm_rules",
      "mod_crm_rule_runs",
      "mod_crm_outbox",
      "mod_crm_webhooks",
      "mod_crm_webhook_deliveries",
      "mod_crm_api_keys",
      "mod_crm_audit_log",
      "mod_crm_import_jobs",
      "mod_crm_import_rows",
      "mod_crm_job_runs",
      "mod_crm_sync_errors",
      "mod_crm_tombstones",
      "mod_crm_connectors",
      "mod_crm_sync_connections",
      "mod_crm_sync_secrets",
      "mod_crm_sync_items",
      "mod_crm_sync_runs",
      "mod_crm_record_links",
      "mod_crm_pipeline_by_stage",
      "mod_crm_leads_by_source",
      "mod_crm_closed_won_by_period",
    ],
    dml: ["mod_notifications"],
    triggersOn: [
      "profiles",
      "organizations",
      "memberships",
      "auth_events",
      "mod_notifications",
    ],
  },
  env: { hasServer: true },
});
