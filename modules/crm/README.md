# Dream CRM (`@acme/mod-crm`)

A Salesforce-compatible CRM module for the Dream Starter Kit, for a company
working with its own team on its own email domain. Mounted at `/a/crm`.

## Menu

On the web (kit ≥ 2.5), **CRM** is a collapsible group in the sidebar with
Leads, Accounts, Contacts, Opportunities, Cases and Tasks. CRM Home stays in
the CRM's own tab bar. Each item is its own row in `/admin` → Navigation, so
staff can rename, reorder, move or turn them off. The native app keeps a
single **CRM** tab.

## Install

```bash
pnpm mod add dream:crm
pnpm install && pnpm db:reset && pnpm db:gen-types
```

Requires kit ≥ 2.3.0 (module access checks, settings on the module's page in
`/admin`, and the notifications 1.1 producer contract) and the `notifications`
module (pre-installed). Billing data is used when the `billing` module is
installed.

**Cases (1.2).** Support cases (Salesforce Case, HubSpot tickets) live at
`/a/crm/cases`. They have a list, a board by status, and a record page with
a **Feed**. In the Feed, replies marked **Visible to client** reach the
customer (in the client portal); other comments stay internal. Other modules
build on the CRM through the contracts in
[docs/CONNECTORS.md](docs/CONNECTORS.md).

## Who can use the CRM

Set on the CRM's page in `/admin` (**Modules → CRM**), together with
all of the CRM's settings. The in-app settings link goes there too.

- **Staff only** (the default). Only users with staff access
  (`profiles.is_staff`) can use the CRM, and they all share **one company
  CRM**: the CRM that receives product sign-ups (each sign-up becomes a
  contact, its workspace an account). The first staff member to open the CRM
  creates it, adopting their personal CRM if they already had one.
- **Non-staff users:**
  - don't see **CRM** in the menu (web or native);
  - are redirected from `/a/crm` to `/a`;
  - can't read or change any CRM data. Postgres enforces this
    (`mod_crm_access_ok()`, `mod_crm_role()` and a restrictive policy on every
    CRM table), not just the UI.
- **Staff roles:** staff are admins of the company CRM by default. A CRM
  admin can give a staff member a narrower role (manager, rep or read-only)
  under **Members & roles**.
- **Everyone signed in.** Every user also gets their own CRM: their
  workspace's CRM, or a personal one. Staff keep working in the company CRM.

**Upgrading from 1.0.** The default is staff only. After updating, non-staff
lose access until an admin chooses **Everyone signed in**. Their CRMs and data
are kept, just hidden.

## What's here

| Path                               | What                                                                                                                                                                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/001_core.sql` | Workspace, roles, picklists, custom fields, Salesforce record tables (+ `sf_*`/`hs_*` ids), associations, timeline, history, automation/webhook/API/import/sync tables, RLS                                                  |
| `002_logic.sql`                    | Stamps, protected fields, picklist + custom-field validation, stage/task/event logic, activity relations, field history, outbox, assignment notifications                                                                    |
| `003_functions.sql`                | Lead conversion, search, bulk edit, timeline, dashboard, reports, merge, privacy delete, billing roll-up, purge, sync lease                                                                                                  |
| `004_workspace.sql`                | Workspace creation (staff, once), default picklists, sample data, report views                                                                                                                                               |
| `005_signup_sync.sql`              | Sign-ups → Contacts, organizations → Accounts, memberships → associations, auth emails + sign-ins + notifications → timeline                                                                                                 |
| `006_access.sql`                   | Who can use the CRM (staff only / everyone), the shared company CRM for staff, access-enforcing RLS                                                                                                                          |
| `007_cases.sql`                    | Cases + case comments + case email (U1); assignment notifications via the notifications contract; customer identity, record links and connector registration for siblings                                                    |
| `013_mcp.sql`                      | SQL behind the MCP tools: current scope, account overview, reports, per-id bulk edits, case comment delete                                                                                                                   |
| `src/server/mcp`                   | The `crm_*` MCP tools (kit ≥ 2.14), run as the caller                                                                                                                                                                        |
| `src/admin`                        | The settings on the CRM's page in `/admin` (`AdminSettings`), drawn in Payload's admin style (`payload-ui.tsx`); the app's settings screen uses shadcn (`settings-ui.tsx`). `./admin-ui` exports the kit for sibling modules |
| `src/registry`                     | The field registry (Salesforce API names, HubSpot properties)                                                                                                                                                                |
| `src/validators`                   | Registry-driven zod schemas                                                                                                                                                                                                  |
| `src/db/database.types.ts`         | Generated types for the CRM tables (`node modules/crm/scripts/gen-types.mjs`)                                                                                                                                                |
| `tests/`                           | Unit tests (`pnpm test`); `tests/rls` runs with the kit's `pnpm test:rls`                                                                                                                                                    |

## Development

Since v1.0.0 migrations are append-only: add a new numbered file, never edit
a released one. To re-materialize and reset locally after changing one, from
the host repo root:

```bash
modules/crm/scripts/dev-resync.sh
node modules/crm/scripts/gen-types.mjs
```

Tests: `pnpm test` runs the unit tests; `tests/rls` runs with the kit's
`pnpm test:rls` (needs the local stack).

**SECURITY DEFINER functions.** Every function in `public` can be called over
the REST API by the `anon` role, and module SQL can't `REVOKE`. A definer
function must check its caller in its own body (`auth.uid()`, `auth.role()`,
`auth.jwt()`), for internal helpers with:

```sql
if coalesce(current_setting('mod_crm.internal', true), '') <> 'on'
   and coalesce((select auth.role()), '') in ('anon', 'authenticated') then
  raise exception '<fn>: not allowed' using errcode = '42501';
end if;
```

or go on the reviewed `GUARDED_BY_HELPER` list in
`tests/rls/definer-guards.test.ts` with a case proving an anonymous call gets
nothing. That suite fails on any other definer function.

## Licence

Proprietary — see the repository owner. Not for redistribution.
