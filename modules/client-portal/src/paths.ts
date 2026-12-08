/**
 * Where the portal's pages live (manifest `routes`, kit 2.12 `base: ""`):
 * each client section at its own /a/<path>, the overview and staff tools
 * under /a/portal. Web, native and the server build their links from here.
 */
export const PORTAL_PATHS = {
  /** Overview (clients), or where staff start. */
  home: "/a/portal",
  tickets: "/a/tickets",
  /** CRM tasks assigned to the client (crm 1.5, 016). */
  tasks: "/a/tasks",
  /** Every CRM task shared with the client. */
  tasksAll: "/a/tasks/all",
  messages: "/a/messages",
  forms: "/a/forms",
  quotes: "/a/quotes",
  /** Clients: ask for a quote (a CRM opportunity, 015). */
  quoteRequest: "/a/quotes/request",
  /** Staff: quotes, drafted from CRM opportunities. */
  staffQuotes: "/a/portal/quotes",
  /** Staff: who may use the portal. */
  access: "/a/portal/access",
  /** Staff: a client's workspace (`?account=`). */
  workspace: "/a/portal/workspace",
  /** Staff: the project for a deal (`?opportunity=`). */
  project: "/a/portal/project",
  /** The Projects module's page (the client's workspace board). */
  projects: "/a/projects",
} as const;
