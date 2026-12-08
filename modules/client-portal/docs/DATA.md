# Data and access

## Who is a client

A client is a **CRM contact in the company CRM whose `linked_user_id` is
their login**. The CRM's sign-up sync creates and links that contact. The
client's company is the **account linked to their workspace**
(`linked_org_id`), plus the contact's own account. Staff are never clients.

`mod_client_portal_identity()` resolves the caller. It builds on the CRM's
`mod_crm_customer_identity()` and the portal's access rules:

| Setting (`/admin`)  | Who gets in                                                                |
| ------------------- | -------------------------------------------------------------------------- |
| `invited` (default) | Contacts staff invited, or anyone at an account staff opened to the portal |
| `everyone`          | Every client with a contact                                                |
| `off`               | Nobody but staff                                                           |

A contact marked `disabled` is always out.

### Workspace tenancy (0.3)

With **Company comes from: Their workspace** (`tenancy = 'workspace'`,
`/admin` → Modules → Client portal → Access), a client's company is the CRM
Account linked to their **active workspace** (kit ≥ 2.11, crm ≥ 1.4):

- every member of a workspace linked to an Account is its client (being in
  the workspace is the invitation; `access = 'off'` and a disabled contact
  still keep them out);
- `account_ids` is that one Account, so someone in two companies sees one at
  a time, following the kit's workspace switcher;
- tickets opened in the portal are filed under that Account (a trigger on
  `mod_crm_cases`); tickets they opened themselves stay visible to them;
- turning it on locks Projects (≥ 0.2) to Companies mode, so the portal and
  Projects agree on who the client is; clients see their company's board at
  `/a/projects`, and the portal's Overview shows a card of their open tasks.

Staff set clients up from the CRM:

- **Create client workspace** (Account → More): makes the workspace (no
  owner yet, staff don't join it), links it to that Account
  (`mod_crm.adopt_account`), opens the portal for it, and sends invites with
  roles through the kit (`ctx.host.workspaces`). The first Owner invite
  accepted owns it; roles change later on its Members page.
- **Portal access → Invite** on a contact whose Account has a workspace sends
  that workspace's invite (one email).
- **Create project** (Opportunity → More): the Opportunity's project in its
  Account's workspace (`mod_projects_create_linked_project`), made once.

Cases and messages can name an Opportunity of the client's Account (shown to
clients as a project): `mod_crm_cases.opportunity_id` (crm 1.4) and
`mod_client_portal_threads.opportunity_id`; `mod_client_portal_opportunities()`
lists the client's open ones. `mod_client_portal_consistency()` (staff, `GET
/staff/consistency`) lists what drifted: customer workspaces with no Account,
Accounts opened to the portal with no workspace, threads or projects whose
deal belongs to another company.

The default stays `account` (0.2 behaviour).

**Visibility** decides which tickets a client sees:

- `account` (default): their company's tickets;
- `own`: only the tickets they opened.

Visibility is a site setting, and can be overridden per account.

`mod_client_portal_access_ok()` is the module's access check (manifest
`access.check`). It hides the menu entry and redirects the pages for anyone
who isn't staff or an admitted client. RLS and the functions enforce the
same rule.

## Staff preview

Staff can preview a workspace as its members see it (kit ≥ 2.12: the
sidebar workspace switcher, `public.staff_member_preview_org()`). The preview
belongs to one session (other devices stay in staff mode) and lasts 12 hours
at most. While it is on, for that session:

- `mod_client_portal_is_staff()` is false, so every staff shortcut in the
  policies and functions is off;
- `mod_client_portal_identity()` returns the previewed workspace's company
  Account with `account` visibility and no contact, when the portal would let
  that Account's clients in (`tenancy = 'workspace'`, or under `account`
  tenancy: access `everyone`, the Account enabled, or one of its contacts
  invited);
- `mod_client_portal_me()` returns `preview: true` and records no visit;
- every client write raises `42501` ("The preview is read-only"):
  `mod_client_portal_assert_writable()` runs first in each write function,
  and restrictive insert policies cover threads and messages.

With `own` visibility a real client sees only their own tickets; the preview
shows the whole Account's client-visible tickets.

## Tickets are CRM cases

| Portal                  | CRM                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Ticket                  | `mod_crm_cases`; portal-opened tickets have origin `Portal`                                                        |
| A reply the client sees | `mod_crm_case_comments` with `is_published = true`                                                                 |
| An internal note        | `is_published = false` (never returned to clients)                                                                 |
| A reply by email        | A published comment (origin `email`) plus a `mod_crm_email_messages` row (`case_id`, `source = 'inbound'`)         |
| Status shown to clients | The CRM status, relabelled by `status_labels` in the settings (for example Waiting on Customer → "Waiting on you") |

## Tasks are CRM tasks

Staff share CRM tasks with clients through two checkboxes on the task
(crm 1.5, dream-mod-crm docs/CONNECTORS.md §4). Assigned To (`owner_id`)
stays the internal owner and Name (`contact_id`) is the client contact.

| Portal                       | CRM                                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| My Tasks (`/a/tasks`)        | `mod_crm_tasks` with `assigned_to_client = true` whose `contact_id` is the client                                    |
| All Tasks (`/a/tasks/all`)   | `visible_to_client = true`: the client's own, or their Account's with `account` visibility                           |
| A task the client never sees | `visible_to_client = false` (assigning a task to the client always makes it visible)                                 |
| The client marks a task done | `status` set to the first closed task status (Completed), as CRM system code; reopening sets the default open status |
| Status shown to clients      | The CRM status picklist's label and tone                                                                             |

Clients can complete or reopen only tasks assigned to the client: their own,
or a colleague's with `account` visibility. Staff previewing a workspace see
its tasks read-only; staff on **All workspaces** see every portal client's
tasks with the client's name.

**Clients never read CRM tables.** The CRM's RLS gives non-staff no rows.
Clients use these SECURITY DEFINER functions instead:

- `mod_client_portal_cases`, `_case`: read tickets;
- `_create_case`, `_add_case_comment`, `_set_case_open`: write tickets;
- `_respond_quote`, `_submit_form`: quotes and forms;
- `_tasks`: read tasks shared with the client, `_complete_task`: complete or
  reopen a task the client owes (016).

Each function resolves the caller first and returns only client-safe
fields. Writes run as CRM system code through the CRM's documented
`mod_crm.internal` flag (dream-mod-crm docs/CONNECTORS.md). The CRM's
triggers still apply: numbering, validation, history and assignment
notifications.

## Portal tables (RLS)

| Table                                                                    | Clients                                                          | Staff                                                   |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------- |
| `mod_client_portal_site` (settings)                                      | read                                                             | write through `mod_client_portal_save_settings`         |
| `_site_secrets` (reply-address key)                                      | —                                                                | — (definer functions only)                              |
| `_accounts`, `_contacts` (who's in)                                      | —                                                                | read/write                                              |
| `_threads`, `_messages`, `_reads`                                        | Their own threads (or their company's); internal messages hidden | everything                                              |
| `_quotes`, `_quote_lines`                                                | Sent quotes they may see; drafts hidden                          | everything; only drafts can be edited                   |
| `_attachments`                                                           | Files on records they see, except internal ones                  | everything                                              |
| `_form_routes`                                                           | Forms shown in the portal                                        | read/write                                              |
| `_inbound_emails`                                                        | —                                                                | read                                                    |
| Sync tables (`_providers`, `_connections`, `_external_links`, `_sync_*`) | —                                                                | read; manage connections. Secrets are service-role only |

Every table also has a restrictive "no anonymous sessions" policy.

## In the CRM

- **Record links:** "Portal access" on contacts and accounts, and "Create
  quote" on opportunities. Registered in `005_crm_links.sql` through
  `mod_crm_register_record_link`.
- **Connectors list:** an entry in the CRM's connectors list.
- **Timeline events:** portal events on the contact, account or case
  timelines (`mod_crm_log_event`). They cover tickets opened or closed in the
  portal, messages, quotes sent or answered, and form submissions.

## Removing the module

`pnpm mod remove client-portal` runs `supabase/drop.sql`. It drops the
portal's tables, functions and triggers, and unregisters its CRM links and
notification categories. Cases and comments stay in the CRM.
