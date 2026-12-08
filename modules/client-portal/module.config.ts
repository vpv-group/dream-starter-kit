import { defineModule } from "@acme/mod-kit";

/**
 * Client portal — the CLIENT view of Dream CRM.
 *
 * Clients (CRM contacts linked to their login) open support tickets (CRM
 * Cases) and follow them, message your team, fill in request forms and
 * review quotes. Staff work the same pages with "All workspaces" picked in
 * the sidebar switcher: every client's tickets, conversations and quotes,
 * internal notes and drafts included (and tickets in the CRM, /a/crm/cases).
 * Settings live on the module's page in /admin.
 *
 * Builds on the CRM's sibling contracts (dream-mod-crm docs/CONNECTORS.md)
 * and the notifications producer contract; extends to external tools
 * (Linear, GitHub, Monday, Notion, …) through provider adapters
 * (docs/SYNC.md).
 *
 * Docs: README.md, docs/DATA.md, docs/NOTIFICATIONS.md, docs/EMAIL.md,
 * docs/SYNC.md.
 */
export default defineModule({
  slug: "client-portal",
  name: "Client portal",
  version: "0.6.0",
  // Kit 2.11: staff-made workspaces (ctx.host.workspaces), the current
  // workspace, and slots (Projects' Overview card). Kit 2.12: routes.base ""
  // (pages at /a/tickets, /a/messages…) and the member preview. Tasks
  // (016) read crm 1.5's client-task checkboxes.
  kitCompat: ">=2.16.0 <3",
  description:
    "A portal for your clients: tickets, messages, request forms and quotes — the client side of Dream CRM.",
  requires: ["crm", "notifications"],
  requireVersions: { crm: ">=1.7.0" },
  // Staff, or a client allowed in by the portal's access setting
  // (mod_client_portal_access_ok, 001_core.sql). RLS enforces the same rule.
  access: { check: "mod_client_portal_access_ok" },
  admin: { settingsComponent: true },
  nav: {
    // Web: sidebar items for the client sections (kit ≥ 2.5), shown only to
    // non-staff ("members"; staff reach them too, kit ≥ 2.12). Projects is the
    // Projects module's own item (/a/projects). Staff rename, reorder or turn
    // these off in /admin → Navigation. Turn off Quotes / Messages / Submit a
    // Request there when that portal feature is off. Native keeps the single
    // Support tab.
    web: [
      // The Overview (/a/portal): clients' support home, and the staff
      // portal's (with All workspaces). Same row as native's Support tab
      // (rows merge by href). It also titles the header on /a/portal and the
      // staff tools under it, which otherwise fell back to "Dashboard".
      {
        title: "Support",
        href: "/a/portal",
        icon: "IconLifebuoy",
        order: 34,
      },
      // My requests, Tasks and Quotes are collapsible groups: a group's row only
      // opens and closes its submenu, so its href just names the row (no
      // page; rows sharing an href merge, and /a/portal is native's Support
      // tab). After the kit's Reminders (30) in a fresh menu.
      {
        title: "My requests",
        href: "/a/requests",
        icon: "IconTicket",
        order: 35,
        audience: "members",
        children: [
          {
            title: "View All Requests",
            href: "/a/tickets",
            audience: "members",
          },
          {
            title: "Submit a Request",
            href: "/a/forms",
            audience: "members",
          },
        ],
      },
      // CRM tasks shared with the client (crm 1.5 Visible to Client); My
      // Tasks are the ones assigned to them (Assigned to Client).
      {
        title: "Tasks",
        href: "/a/tasks-menu",
        icon: "IconChecklist",
        order: 36,
        audience: "members",
        children: [
          {
            title: "My Tasks",
            href: "/a/tasks",
            audience: "members",
          },
          {
            title: "All Tasks",
            href: "/a/tasks/all",
            audience: "members",
          },
        ],
      },
      {
        title: "Quotes",
        href: "/a/quotes-menu",
        icon: "IconFileInvoice",
        order: 37,
        audience: "members",
        children: [
          {
            title: "View All Quotes",
            href: "/a/quotes",
            audience: "members",
          },
          {
            title: "Request a quote",
            href: "/a/quotes/request",
            audience: "members",
          },
        ],
      },
      {
        title: "Messages",
        href: "/a/messages",
        icon: "IconMessages",
        order: 38,
        audience: "members",
      },
    ],
    native: [
      {
        title: "Support",
        href: "/a/portal",
        icon: "IconLifebuoy",
        order: 15,
      },
    ],
  },
  routes: {
    // Each page at /a/<path> (kit 2.12 routes.base ""): the client sections
    // at /a/tickets, /a/quotes, /a/messages and /a/forms (staff work them
    // with "All workspaces"), the overview and staff tools under /a/portal
    // (src/paths.ts).
    // Tables, settings and /api/mod/client-portal keep the slug. The kit
    // redirects the old /a/client-portal/… links, as `moved` maps them.
    base: "",
    moved: {
      "": "portal",
      staff: "messages",
      "staff/access": "portal/access",
      "staff/quotes": "portal/quotes",
      "staff/workspace": "portal/workspace",
      "staff/project": "portal/project",
    },
    web: [
      { path: "portal", component: "ClientPortalPage" },
      { path: "portal/access", component: "PortalAccessPage" },
      { path: "portal/quotes", component: "PortalStaffQuotesPage" },
      { path: "portal/quotes/[id]", component: "PortalStaffQuotePage" },
      { path: "portal/workspace", component: "PortalStaffWorkspacePage" },
      { path: "portal/project", component: "PortalStaffProjectPage" },
      { path: "tickets", component: "PortalTicketsPage" },
      { path: "tickets/[id]", component: "PortalTicketPage" },
      { path: "tasks", component: "PortalMyTasksPage" },
      { path: "tasks/all", component: "PortalAllTasksPage" },
      { path: "messages", component: "PortalMessagesPage" },
      { path: "messages/[id]", component: "PortalThreadPage" },
      { path: "forms", component: "PortalFormsPage" },
      { path: "forms/[id]", component: "PortalFormPage" },
      { path: "quotes", component: "PortalQuotesPage" },
      { path: "quotes/request", component: "PortalQuoteRequestPage" },
      { path: "quotes/[id]", component: "PortalQuotePage" },
    ],
    native: [
      { path: "portal/index", component: "ClientPortalScreen" },
      { path: "tickets/index", component: "PortalTicketsScreen" },
      { path: "tickets/[id]", component: "PortalTicketScreen" },
      { path: "messages/index", component: "PortalMessagesScreen" },
      { path: "messages/[id]", component: "PortalThreadScreen" },
    ],
  },
  widgets: { web: "ClientPortalWidget", native: "ClientPortalWidget" },
  server: { routes: true, publicRoutes: true },
  database: {
    tables: [
      "mod_client_portal_site",
      "mod_client_portal_site_secrets",
      "mod_client_portal_accounts",
      "mod_client_portal_contacts",
      "mod_client_portal_attachments",
      "mod_client_portal_form_routes",
      "mod_client_portal_inbound_emails",
      "mod_client_portal_threads",
      "mod_client_portal_messages",
      "mod_client_portal_reads",
      "mod_client_portal_quotes",
      "mod_client_portal_quote_lines",
      "mod_client_portal_providers",
      "mod_client_portal_connections",
      "mod_client_portal_connection_secrets",
      "mod_client_portal_external_links",
      "mod_client_portal_sync_outbox",
      "mod_client_portal_sync_inbound",
      "mod_client_portal_sync_runs",
    ],
    dml: [
      "mod_crm_cases",
      "mod_crm_case_comments",
      "mod_crm_email_messages",
      "mod_crm_opportunities",
      // Clients complete tasks assigned to them (016).
      "mod_crm_tasks",
    ],
    triggersOn: ["mod_crm_cases", "mod_crm_case_comments"],
  },
  env: { hasServer: true },
});
