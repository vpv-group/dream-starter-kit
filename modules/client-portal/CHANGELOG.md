# Changelog

## Unreleased

QA and polish pass on the web portal. No migrations.

### Added

- **Support in the web menu** (`/a/portal`, order 34). It shares its row with
  the native Support tab, so the page header reads "Support" instead of
  "Dashboard". Existing menus keep their rows; turn on Web App for the
  Support row in `/admin` → Navigation to get it.

### Fixed

- Closing a ticket, disabling a client's access and closing an account's
  portal now ask for confirmation first.
- A failed upload no longer shows "Uploaded."; the toast counts the files
  that were stored.
- Pressing Enter in the Accept or Decline quote dialog submits it.
- A failed send after saving a new quote no longer leaves a copy behind:
  the editor opens the saved draft and says it wasn't sent.
- An error loading the portal shows an error with Retry, not "Staff only".
- The staff client view and member preview hide New ticket, the composer,
  Accept/Decline and other write controls (they were read-only server-side
  but looked usable).
- Partners no longer see Access, Portal settings or the gear.
- Overview, widget and native counts use the totals, not the first 100
  tickets.
- Opening an attachment no longer navigates the page away.
- The board orders its columns by your configured statuses.
- Staff replies show once as "Support", without a duplicate badge.
- Staff Messages keeps the staff tabs, and the Open/Closed filter is kept in
  the URL.
- Access shows "Via account" for people who reach the portal through an open
  account, instead of "Not invited".
- Phones: the tickets table, message threads (staff and client), the staff
  tabs and the quote editor fit the screen, and the thread's composer stays
  above the bottom tab bar. Staff tools line up with their tabs.
- The tickets table fits phones; the quote editor's account and deal pickers
  and Valid until date work from the keyboard (shadcn Command and Date
  picker).
- The staff Requests page describes what a submission becomes (a ticket, an
  opportunity, or stored).
- The quote editor warns before you leave with unsaved changes (a dialog
  for links in the app, the browser's prompt on reload or close).
- Creating a ticket goes straight to it; the sheet no longer empties on
  screen first.
- Errors on every page offer Retry; loading tiles and headers show skeletons.

## 0.5.0

Needs crm 1.5.0 (the task checkboxes Assigned to Client and Visible to
Client); `pnpm mod update` updates the CRM first. `016_client_tasks.sql` adds
`mod_client_portal_tasks` and `mod_client_portal_complete_task`. The manifest
now writes `mod_crm_tasks` (`database.dml`).

### Added

- **Tasks for clients.** A new **Tasks** menu (after My requests) with
  **My Tasks** (`/a/tasks`), the CRM tasks the client owes, and **All Tasks**
  (`/a/tasks/all`), every task your team shared with them. Each shows the
  due date (overdue in red), status, priority and owner, with Open,
  Completed and All filters and search. Clients tick off a task they owe and
  the CRM task closes; they can reopen it. Staff see every portal client's
  tasks with **All workspaces**, and a workspace's tasks read-only when
  previewing it.
- **Existing menus get the new item** when the kit seeds navigation defaults;
  Quotes and Messages move to orders 37 and 38 in fresh menus. Rename or turn
  it off in `/admin` → Navigation.

## 0.4.0

Needs kit 2.12.0 (`routes.base` and the member preview) and, for clients to
see Projects in the menu, Projects 0.3.0.
`011_staff_preview.sql` adds functions and two restrictive insert policies,
and replaces `mod_client_portal_is_staff`, `_identity`, `_me` and the client
write functions with the same signatures. `012_portal_path.sql` re-creates
the functions that build notification links, with only the path changed, and
re-registers the CRM record links. `013_staff_client_view.sql` adds
functions and replaces `mod_client_portal_previewing`, `_identity` and `_me`
with the same signatures; `014_staff_tickets.sql` adds the staff ticket
functions and replaces `mod_client_portal_cases` and `_case` with the same
signatures; `015_quote_request.sql` adds `mod_client_portal_request_quote`.

### Changed

- **Each section is its own page under `/a`** (was `/a/client-portal/…`), on
  web and native: `/a/tickets`, `/a/messages`, `/a/forms` and `/a/quotes` for
  clients and staff, the overview at `/a/portal`, and the staff tools at
  `/a/portal/quotes`, `/a/portal/access`, `/a/portal/workspace` and
  `/a/portal/project`. The
  kit redirects the old paths, query string kept, so links in emails and
  notifications already sent keep working. Nav items, the CRM's record links
  and new notifications use the new paths; `PORTAL_PATHS` lists them. Tables,
  settings and the API (`/api/mod/client-portal/…`) are unchanged.
- **No Client inbox.** Staff answer conversations in **Messages**
  (`/a/messages`) with All workspaces picked; its menu item is gone and old
  `/a/client-portal/staff/…` links open Messages.
- **Grouped menu.** On the web, **My requests** opens a submenu with
  **View All Requests** (`/a/tickets`, was the My cases item) and **Submit a
  Request** (`/a/forms`), and **Quotes** one with **View All Quotes**
  (`/a/quotes`) and **Request a quote** (`/a/quotes/request`). The portal's
  items now sit after the kit's Reminders in a new menu. Existing menus keep
  their items and order (the new group rows are added): in `/admin` →
  Navigation, rename the items, set their **Group** and drag the groups where
  you want them.
- **No tab bar.** The client pages drop their Overview / Tickets / Messages
  / Requests / Quotes tabs; the sidebar menu already links each one.
- **No Projects tab.** Clients open Projects from its own menu item
  (`/a/projects`, Projects ≥ 0.3); the Overview keeps its Projects card. The
  portal's Projects menu item and its `/projects` pages are gone (old links
  redirect to `/a/projects`).

### Added

- **Request a quote** (`/a/quotes/request`, and a button on Quotes). The
  request opens an opportunity in the company CRM
  (`mod_client_portal_request_quote`, 015), which staff turn into a quote
  (CRM → More → Create quote). If staff show a portal form set to **Create
  an opportunity**, that form is the request instead.

- **Staff work the client pages** (web), following the sidebar switcher.
  With **All workspaces**, `/a/tickets` lists every portal client's tickets
  (with the client's name) and a ticket shows internal notes; staff reply,
  add internal notes, close and reopen (`mod_client_portal_staff_reply`,
  `_staff_set_case_open`, 014). `/a/messages` lists every client's
  conversations (internal notes, "Make a case"), `/a/quotes` the staff
  quotes, drafts included, and `/a/portal` is a staff overview across every
  client; `/a/forms` lists the forms with a link to edit each in the CMS.
  With **one workspace** picked, staff
  see those pages exactly as its clients do, read-only, under a banner: the
  page sends the workspace in the `x-client-portal-view` header (`view.ts`,
  013), which the database honours for staff only.

- **Preview as a client.** When staff preview a workspace from the kit's sidebar workspace switcher, the portal shows them that workspace's CRM
  Account as its clients see it: account-wide, without internal notes or
  draft quotes. The preview is read-only: opening tickets, commenting,
  messaging, answering quotes, submitting requests and uploading are refused.
  `mod_client_portal_me()` returns `preview: true` and a `client` with no
  `contact_id`.

### Fixed

- The forms list no longer fails when a form route names an id the forms
  collection can't hold (e.g. text in a numeric-id database): that route is
  skipped. The RLS forms test removes its route even when it fails.

## 0.3.0

Needs kit 2.11.0 and crm 1.4.0 (Projects 0.2.0 for the Projects tab).
`010_workspaces.sql` adds columns, functions and record links;
`mod_client_portal_create_case` gains an optional `_opportunity` argument.

### Added

- **Workspace tenancy** (`/admin` → Client portal → Access → Company comes
  from): a client's company is the CRM Account of their active workspace, and
  every member of it is a client. Tickets are filed under it. Turning it on
  locks Projects to Companies.
- **Projects in the portal**: a Projects tab (web and mobile) and an Overview
  card, rendered by Projects ≥ 0.2 through slots; a "Projects" sidebar item for
  clients.
- **Create client workspace** on CRM Accounts: the workspace, linked to the
  Account, with invites and roles (staff). Portal access invites go to the
  Account's workspace when it has one.
- **Create project** on CRM Opportunities (Projects ≥ 0.2).
- Tickets and messages can name the client's deal (an Opportunity, shown as a
  project).
- `mod_client_portal_consistency()` and `GET /staff/consistency`.

### Changed

- CI is the kit's reusable module CI (`pnpm mod ci`): installed the way an
  app installs it, on the oldest and newest kit kitCompat allows, plus kit
  main nightly. The release gate installs crm v1.4.0.

### Fixed

- The settings screen in `/admin` no longer imports `cn` from `@acme/ui`,
  which the kit's admin lint rule refuses (the admin doesn't load the app's
  Tailwind). Apps whose CI lints installed modules failed on 0.1.0.

See docs/DATA.md → Workspace tenancy.

## Unreleased

Needs kit 2.5.0 or later.

### Changed

- The web sidebar gets one item per client section: My cases, Quotes,
  Messages and Submit a Request, shown only to non-staff. They replace the
  single "Support" item on the web; the native app keeps its Support tab.
  **Upgrading:** in `/admin` → Navigation, open Support and untick **Web**.

### Fixed

- Staff are never clients. A staff member whose login was linked to a CRM
  contact got a client identity and saw the client portal instead of the
  staff screens. `009_staff_not_clients.sql` makes
  `mod_client_portal_identity()` return no row for staff.

## 0.2.1 — 2026-11-26

Security fix. Upgrade with `pnpm mod update client-portal`; the new migration
only replaces function bodies (same signatures), so no data changes. Works
with CRM 1.2.0 or later; CRM 1.3.1 carries the matching CRM fixes.

### Fixed

Seven SECURITY DEFINER functions answered anyone who called them over the
REST API (`POST /rest/v1/rpc/<fn>` with the anon key, or from a Supabase
anonymous-user session). `008_definer_guards.sql` adds caller checks:

- `mod_client_portal_reply_address()` minted a valid signed reply-by-email
  address for any case or thread id, which defeated the signature that
  guards reply by email. Now only internal callers, staff, and clients who
  can see that case or thread get one.
- `mod_client_portal_parse_reply_address()` checked reply-address signatures
  for anyone. Now internal only (inbound email runs as the service role).
- `mod_client_portal_person_name()` returned any user's display name, or the
  local part of their email. Now `null` unless the caller uses the portal
  (staff or a client) or it runs inside the portal's own functions and
  triggers.
- `mod_client_portal_case_json()` formatted a caller-supplied case row,
  which exposed contact and owner names, reply counts and last activity of
  any case id. The row must now match a stored case the caller can see.
- `mod_client_portal_case_recipient()` mapped a caller-supplied contact id to
  its login. Now only for the portal's notification triggers.
- `mod_client_portal_pick_owner()` returned a CRM's default owner or the
  first staff user when round robin is off. Now internal only.
- `mod_client_portal_me()` returned the portal's settings to anyone. Now
  requires a signed-in, non-anonymous user.

The other 19 definer functions the kit's `[definer-guards]` warning lists
already refused anonymous callers through `mod_client_portal_assert_client()`,
`_is_staff()`, `_internal()` or `_identity()`, or return only public labels
(`_status_view`).

### Changed

- `mod_client_portal_parse_reply_address()` is no longer callable by signed-in
  users; the RLS suite now calls it as the service role.

### Added

- `tests/rls/definer-guards.test.ts` (runs with the kit's `pnpm test:rls`):
  fails on any definer function with no `auth.*` check that isn't on its
  reviewed `GUARDED_BY_HELPER` list, and calls every listed and fixed
  function as `anon` and as an anonymous-user session, checking each is
  refused or returns nothing and that no row changes.
