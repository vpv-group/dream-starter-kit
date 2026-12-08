# Client portal (`@acme/mod-client-portal`)

A portal for your clients, and the client side of **Dream CRM**. Clients:

- open support tickets and follow them;
- message your team;
- fill in request forms;
- review and accept quotes.

Your team works the same records in the CRM and in the portal's staff
screens. Each section is its own page under `/a` (below; the slug stays
`client-portal`, and the kit redirects the old `/a/client-portal/…` links).

| Clients                                                                                                                           | Staff                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Overview** (`/a/portal`): open tickets, what waits on them, unread messages, quotes to review                                   | **CRM → Cases** (`/a/crm/cases`): tickets are CRM cases. The Feed's **Visible to client** switch sends a reply to the client; everything else stays internal |
| **Tickets** (`/a/tickets`): list, board, detail with the conversation, replies, attachments, close/reopen                         | **Messages** (`/a/messages`, with All workspaces picked): every client's conversations, internal notes, "Make a case"                                        |
| **Messages** (`/a/messages`): conversations with your team                                                                        | **Quotes** (`/a/portal/quotes`): draft from an opportunity (CRM → More → Create quote), send, track                                                          |
| **Requests** (`/a/forms`): your Payload forms (Marketing → Forms) that open cases or opportunities                                | **Portal access** (`/a/portal/access`; CRM contact/account → More → Portal access): open the portal to accounts, invite people                               |
| **Quotes** (`/a/quotes`): accept with a typed name, or decline; **Request a quote** (`/a/quotes/request`) opens a CRM opportunity | **Settings**: `/admin` → Modules → Client portal                                                                                                             |

**Workspaces (0.3, kit ≥ 2.11).** With workspace tenancy on, each client
company is a workspace linked to its CRM Account: its members are the
company's clients, staff create it from the Account (**Create client
workspace**) and invite people with roles, and clients see their company's
board in Projects (`/a/projects`, Projects ≥ 0.3). See [docs/DATA.md](docs/DATA.md) → Workspace
tenancy.

The portal has no HubSpot dependency. Clients are CRM contacts linked to
their logins; their company is the CRM account linked to their workspace.
Staff are never clients, even when their login is linked to a contact.
To see what a client sees, staff preview the client's workspace from the
sidebar workspace switcher (kit ≥ 2.12): the portal then shows that
workspace's Account as its clients see it, read-only.

## Menus

On the web (kit ≥ 2.5), clients get these sidebar items. Staff see them
too from kit 2.12 (earlier kits hide them from staff):

| Item                       | Page                |
| -------------------------- | ------------------- |
| My requests (opens a menu) |                     |
| ↳ View All Requests        | `/a/tickets`        |
| ↳ Submit a Request         | `/a/forms`          |
| Tasks (opens a menu)       |                     |
| ↳ My Tasks                 | `/a/tasks`          |
| ↳ All Tasks                | `/a/tasks/all`      |
| Quotes (opens a menu)      |                     |
| ↳ View All Quotes          | `/a/quotes`         |
| ↳ Request a quote          | `/a/quotes/request` |
| Messages                   | `/a/messages`       |

Projects is the Projects module's own item (`/a/projects`). Staff use the
same items with **All workspaces** picked in the sidebar switcher (one
workspace shows that workspace's client view, read-only). Rename, reorder,
regroup or turn off any of them
in `/admin` → Navigation → Web App. The sidebar doesn't know which portal
features are on, so turn off Quotes, Messages or Submit a Request there when
you switch that feature off. The native app keeps a single **Support** tab
(the Overview).

**Upgrading from 0.2 or earlier:** the old web **Support** item stays until you remove
it: in `/admin` → Navigation, open Support and untick **Web**.

## Install

```bash
pnpm mod add dream:crm                     # dream-mod-crm ≥ 1.2 (cases)
pnpm mod add <git url of dream-mod-client-portal>
pnpm install && pnpm db:reset && pnpm db:gen-types
```

Requirements:

- kit ≥ 2.3.0 (the notifications 1.1 producer contract);
- `crm` ≥ 1.2.0;
- the pre-installed `notifications` module.

Install crm first, because the portal `requires` it.

Then, as staff:

1. Open the CRM once. This creates the company CRM, and customers who sign
   up become its contacts.
2. Choose who gets in at `/admin` → Modules → Client portal.

## Optional server setup

| What                                             | How                                                                                                                                                                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reply by email                                   | Set `MOD_CLIENT_PORTAL_INBOUND_SECRET`, point your inbound provider at `/api/mod/client-portal/email/inbound?provider=…`, then turn it on in the settings. See [docs/EMAIL.md](docs/EMAIL.md).                                              |
| Daily housekeeping (expires quotes, prunes logs) | `POST /api/mod/client-portal/cron/housekeeping` with `Authorization: Bearer $CRON_SECRET`. Add `{ "path": "/api/mod/client-portal/cron/housekeeping", "schedule": "0 4 * * *" }` to `apps/nextjs/vercel.json`, or schedule it with pg_cron. |
| Attachments                                      | Nothing to set up. The private bucket `mod-client-portal` is created on the first upload. Files are served through 5-minute signed links.                                                                                                   |

## How it fits together

- **Data** ([docs/DATA.md](docs/DATA.md)):
  - Tickets are `mod_crm_cases`, and replies are `mod_crm_case_comments`
    (`is_published` = visible to the client).
  - Clients never read CRM tables. They reach them only through the portal's
    SECURITY DEFINER functions, which filter by the caller's contact and
    accounts.
  - Messages, quotes, attachments and settings are the portal's own tables,
    under RLS.
- **Notifications** ([docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md)): the
  portal emits through the notifications module's contract and never sends
  email or push itself. The notifications module delivers them: in-app and
  push today, email when its email channel ships.
- **Sync** ([docs/SYNC.md](docs/SYNC.md)): a provider interface so adapter
  modules can sync tickets with Linear, GitHub Issues, Monday, Notion and
  similar tools. Account and contact sync with HubSpot or Salesforce
  belongs to the CRM's connectors.
- **Front end**: the client screens are ported from one-portal's own
  components (ticket header, activity, sidebar, create drawer, kanban,
  dashboard, email parser, link parser) onto `@acme/ui`. Parts one-portal
  had taken from shadcn-admin (the data table, the chat layout) were rebuilt
  from the kit's design system.

## Development

Migrations are local (`supabase/migrations/00N_*.sql`) and append-only once
released. Re-materialize and reset locally, and regenerate this module's
types, from the host repo root:

```bash
modules/client-portal/scripts/dev-resync.sh
node modules/client-portal/scripts/gen-types.mjs
```

Tests:

- `pnpm test`: unit tests (email parsing, the sync engine against a fake
  provider, validators, form handling).
- `tests/rls` runs with the kit's `pnpm test:rls`: who sees what, the
  notifications emitted, reply by email, messages, quotes and forms.
- `tests/rls/definer-guards.test.ts` calls every SECURITY DEFINER function
  as `anon` and as an anonymous-user session and checks each is refused or
  returns nothing.

**SECURITY DEFINER functions.** Every function in `public` can be called over
the REST API by the `anon` role, and module SQL can't `REVOKE`. A definer
function must check its caller in its own body (`auth.uid()`, `auth.role()`,
`auth.jwt()`), for internal helpers with:

```sql
if coalesce(current_setting('mod_client_portal.internal', true), '') <> 'on'
   and coalesce((select auth.role()), '') in ('anon', 'authenticated') then
  raise exception '<fn>: not allowed' using errcode = '42501';
end if;
```

or go on the reviewed `GUARDED_BY_HELPER` list in
`tests/rls/definer-guards.test.ts` with a case proving an anonymous call gets
nothing. That suite fails on any other definer function.

## Licence

Commercial: see [LICENSE](LICENSE) and
[LICENSE.commercial.md](LICENSE.commercial.md) (placeholder terms, as for
Dream CRM).
