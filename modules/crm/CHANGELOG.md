# Changelog

## 1.6.0 — 2026-12-03

MCP tools: the CRM on the kit's `/mcp` server (kit ≥ 2.14). Upgrade with
`pnpm mod update crm`; `013_mcp.sql` only adds functions, so 1.5.x code
keeps working. Run `pnpm test:rls`.

### Added

- **32 `crm_*` tools** (`src/server/mcp`), every one acting as the caller
  (`ctx.asCaller()`): RLS, `mod_crm_can`, the protect / validation triggers
  and the `created_by` / `updated_by` stamps apply exactly as in the app.
  Context (`crm_whoami`, `crm_describe`, `crm_list_members`); records
  (search, list with views / filters / cursors, get with associations,
  related lists, timeline and field history, create, update, upsert by
  email / domain / name, delete, Recycle Bin, bulk update, assign owner,
  convert lead, merge, associate); `crm_get_account` (everything about one
  account in one call); activities (tasks, log a call / meeting / email /
  note, edit a note, timeline, case comments); reports
  (`crm_pipeline_summary`, `crm_report`); and admin-only tools (picklists
  and stages, custom fields, member roles, settings, import, data tools,
  audit log). Write tools are hidden from `read_only`, admin tools from
  everyone but CRM admins. Every result carries `id`, `object`, `title`
  and `url` (`/a/crm/<object>/<id>`); lists page with cursors (≤ 100).
  Contacts' and leads' job `title` column is `job_title` in tool input and
  output, so it doesn't clash with the result's `title`.
- **`authorize`** turns the caller into a grant once per request
  (`{ kind: "staff", role, scopeId }` from `mod_crm_current_scope`). Each
  tool declares `{ object, action, account_scoped }`, and record queries go
  through `limitToGrant`, which does nothing for staff and keeps a future
  `partner` grant to its accounts.
- **`013_mcp.sql`**: `mod_crm_current_scope()` (the caller's CRM and role,
  read-only), `mod_crm_account_overview(_account)`, `mod_crm_report(...)`
  (count / sum / avg grouped by a picklist, owner or month, over
  allow-listed fields), `mod_crm_set_owner_each` and
  `mod_crm_bulk_update_each` (a result per id: changed / unchanged /
  skipped with a reason), all `SECURITY INVOKER`; and
  `mod_crm_delete_case_comment(_comment)` (below).

### Fixed

- **Deleting a case comment failed for everyone.** The comments' read
  policy hides deleted comments, so the soft-delete `UPDATE` failed RLS.
  `mod_crm_delete_case_comment` (definer, its own auth check: the author,
  or a CRM manager or admin who can read the case) does it; the case feed
  (`useUpdateCaseComment`) and the MCP tool both use it.

### Changed

- Shared code the UI and the tools both use moved out of the views, with no
  change to the UI: object / field metadata (`src/registry/meta.ts`: bulk
  fields, importable objects, picklists, custom field types, visibility
  levels, `toApiName`), the import commit and planning
  (`src/data/import-commit.ts`, `prepareImportPlan`), PostgREST filter
  helpers (`src/data/list-query.ts`) and `src/data/db.ts`.

## 1.5.1 — 2026-12-03

Security fixes. Upgrade with `pnpm mod update crm`; `012_security_fixes.sql`
replaces policies, triggers and function bodies only (one new function,
`mod_crm_merge_records`), so no data changes. Run `pnpm test:rls`.

### Fixed

- **Only staff choose the company CRM** (#19). A client session can no
  longer change `receives_signups` (use `mod_crm_set_operator_crm`), a CRM's
  scope ids or its case counter, and only staff change the company CRM's
  settings, even when a non-staff user administers its workspace. Writes to
  settings, pipelines, picklists, custom fields, rules, webhooks and API keys
  need the CRM `admin` role, not just a workspace admin membership.
- **Members can't reset their own CRM role** (#20). The 001 "admins write"
  and 006 "staff admins write" policies on `mod_crm_member_roles` are gone;
  every change goes through `mod_crm_set_member`.
- **`mod_crm_merge` validates `_values`** (#21). It needs at least one
  duplicate, refuses system columns (`owner_id`, ids, `linked_*`,
  `sf_*`/`hs_*`, stamps, `deleted_at`) and unknown columns, and applies the
  rest as the caller, so RLS, protected fields and picklist / custom-field
  validation apply. The definer part is `mod_crm_merge_records`.
- **Record visibility covers history, timeline events and email** (#22).
  `mod_crm_field_history`, `mod_crm_activity_events` and
  `mod_crm_email_messages` rows are readable only when the records they
  belong to are (private visibility, `is_private`, Recycle Bin), and
  `mod_crm_timeline` returns nothing for a record the caller can't read.
- **Binning and restoring need the delete permission** (#23). Setting or
  clearing `deleted_at` from a client checks `mod_crm_can(..., 'delete')`:
  reps bin and restore only their own records; admins and managers any.
- **Records in a personal company CRM keep their owner.** The stamp gave
  every record to the CRM's owner, which in the default company CRM (the
  first staff member's personal CRM) made every other staff member a
  stranger to their own records and undid `mod_crm_set_owner`.
- **Read-only members can't add timeline items or audit entries** (#25).
  `mod_crm_log_event` needs rep or above and a record the caller can read;
  called directly, `mod_crm_audit` records only `import` (rep and above)
  and `export.all`.
- **Cases in merge, privacy delete and purge** (#24). Merging contacts or
  accounts moves their cases; `mod_crm_delete_person` deletes the person's
  cases (their contact or supplied email) with comments and case email;
  `mod_crm_purge` empties binned cases and case comments after 30 days
  (`recycle_bin_cases` in its result).
- **Search** treats `%` and `_` in the query literally, takes at most 10
  results per object (`_limit`, default 5) and 50 in all, best first.

## 1.5.0 — 2026-12-03

Needs kit 2.5.0 or later. Upgrade with `pnpm mod update crm`;
`011_client_tasks.sql` adds two `boolean not null default false` columns to
`mod_crm_tasks`, one trigger and two partial indexes, so no data changes.

### Added

- **Tasks can be shared with the client.** Two checkboxes on Task, unchecked
  by default and shown in the task form and details:
  **Assigned to Client** (`assigned_to_client`, `Assigned_to_Client__c`) marks
  a task the client owes, and **Visible to Client** (`visible_to_client`,
  `Visible_to_Client__c`) lets customer-facing modules show it. Checking
  Assigned to Client also checks Visible to Client (trigger
  `mod_crm_tasks_f_client`). Assigned To (`OwnerId`) and Name (`WhoId`) keep
  their meaning: the internal owner and the client contact. Both fields go
  through import, export, the API and the connectors with their `__c` names.
- **The Tasks list badges client tasks** as "Client owes" or "Shared with
  client".
- **`docs/CONNECTORS.md` §4 "Client tasks"** is the contract for sibling
  modules (the client portal 0.5 reads it).

## 1.4.2 — 2026-12-02

### Changed

- **The CRM menu item is staff only by default** (web and native; its
  submenu follows it). Existing menus keep their setting: change it in
  `/admin` → Navigation → CRM → Audience. No code or schema changes.

## 1.4.1 — 2026-12-01

### Fixed

- **`tests/rls/definer-guards.test.ts` runs in apps with anonymous sign-ins
  off** (future.dev): the anonymous-user case is skipped there, as in
  `crm.test.ts`; the `anon` role is still checked. 1.4.0's suite failed
  `pnpm test:rls` in those apps. No code or schema changes.

## 1.4.0 — 2026-12-01

Needs kit 2.5.0 or later; the workspace parts need kit 2.11.0 (staff-made
workspaces, `staff_rename_workspace`). Upgrade with `pnpm mod update crm`;
`010_workspace_links.sql` adds one nullable column and replaces function
bodies, so no data changes.

### Added

- **A workspace adopts its Account.** When a customer's workspace appears,
  the sign-up sync links the Account a sibling module names in
  `mod_crm.adopt_account` (the client portal's "Create client workspace"), or
  the one unlinked Account at the workspace's (or its owner's company email)
  domain, instead of making a duplicate. Ambiguous domains make a new one.
- **Workspaces staff set up for a customer** (no owner yet, kit 2.11) are
  customer Accounts.
- **Names stay in step both ways:** renaming a linked Account renames the
  workspace.
- **Role changes** relabel the contact ↔ Account association.
- **Cases name an Opportunity** (`opportunity_id`, "Opportunity" on the case
  form; Cases on the Opportunity page). It must belong to the case's Account.

See docs/CONNECTORS.md §3 "Linking a workspace to an Account".

### Changed

- On the web, CRM is a collapsible sidebar group listing Leads, Accounts,
  Contacts, Opportunities, Cases and Tasks. The CRM row opens and closes the
  list; CRM Home stays in the CRM's own tab bar. Each item is its own row in
  `/admin` → Navigation. Existing sites get the items under their CRM row on
  the next boot. The native app keeps a single CRM tab.
- CI is the kit's reusable module CI (`pnpm mod ci`): installed the way an
  app installs it, on the oldest and newest kit kitCompat allows, plus kit
  main nightly.

### Fixed

- The settings screens in `/admin` no longer import `cn` from `@acme/ui`,
  which the kit's admin lint rule refuses (the admin doesn't load the app's
  Tailwind). Apps whose CI lints installed modules failed on 1.2.x.

## 1.3.1 — 2026-11-26

Security fix. Upgrade with `pnpm mod update crm`; the new migration only
replaces function bodies (same signatures), so no data changes.

### Fixed

Seven SECURITY DEFINER functions answered anyone who called them over the
REST API (`POST /rest/v1/rpc/<fn>` with the anon key, or from a Supabase
anonymous-user session). `009_definer_guards.sql` adds caller checks:

- `mod_crm_sync_workspace()` returned the operator CRM's whole settings row
  (employee domains, owner and round-robin user ids, retention, HubSpot
  portal id). It now answers internal callers and members of that CRM only.
- `mod_crm_company_scope()` returned the operator CRM's scope id (a staff
  user's id for a personal company CRM). Now `null` for anon and anonymous
  sessions; signed-in users, including portal clients, are unchanged.
- `mod_crm_access_mode()` returned the access setting. Now `null` for anon and
  anonymous sessions.
- `mod_crm_scope_has_member()`, `mod_crm_is_employee()` and
  `mod_crm_is_employee_email()` answered "is this user in that CRM" (for the
  operator CRM: "is this user staff") and "is this an employee domain". Now
  `false` unless the caller is internal or a member of that CRM.
- `mod_crm_log_sync_error()` inserted any row into `mod_crm_sync_errors`. Now
  internal only (raises `42501` otherwise).

The other 20 definer functions the kit's `[definer-guards]` warning lists
already refused anonymous callers through `mod_crm_internal()`,
`mod_crm_role()` or `mod_crm_can()`.

### Added

- `tests/rls/definer-guards.test.ts` (runs with the kit's `pnpm test:rls`):
  fails on any definer function with no `auth.*` check that isn't on its
  reviewed `GUARDED_BY_HELPER` list, and calls every listed and fixed
  function as `anon` and as an anonymous-user session, checking each is
  refused or returns nothing and that no row changes.
