# CRM: extending it

Recipes for common changes, then the traps that are specific to this module.
Migrations are append-only: never edit `001`–`012` once released. Add
`013_<name>.sql` and redefine what you change with `create or replace`.
Before editing a function, find its **latest** definition
(`grep -n "function public.mod_crm_x" supabase/migrations/*.sql`); several
are redefined in 006, 007, 009 and 010.

## Add a standard field

1. Migration: `alter table public.mod_crm_<table> add column if not exists …`
   with a check constraint for length or range, like the existing columns.
2. Regenerate types: `node modules/crm/scripts/gen-types.mjs`
   (writes `src/db/database.types.ts`).
3. Add a `FieldDef` to the object in `src/registry/objects.ts`: `column`,
   `sfApiName` (Salesforce API name, `…__c` if Salesforce has none),
   `label`, `type`, `section`, and as needed `quickCreate`, `listColumn`,
   `highlight`, `picklistField`, `lookup`, `readOnly`, `hubspot`.
   `tests/registry.test.ts` fails if a business column has no registry
   field, or a field has no column. Forms, lists, filters, record pages,
   import mapping and export all read the registry, so nothing else changes.
4. If the system sets it, add it to the protected list in
   `mod_crm_protect` (redefine it in the new migration) and mark the field
   `readOnly`.
5. If it should appear in field history, recreate the `*_history` trigger
   with the extra column name (`mod_crm_track_history('<object>', …)`).
6. Document it in `docs/FIELDS.md` (with its Salesforce and HubSpot names).

## Add a picklist or stage

- Per CRM, without code: Settings → Picklists & stages
  (`mod_crm_picklist_values`).
- As a default for new CRMs: add rows to `mod_crm_seed_picklists` (004) or
  `mod_crm_seed_case_picklists` (007) in a new migration, and backfill
  existing scopes in the same migration (see how 007 backfills cases).
- Values are API names (`Closed Won`); labels can change, values can't
  without updating every row. Stage rows carry `probability`,
  `forecast_category`, `is_closed`, `is_won`; `mod_crm_opportunity_logic`
  derives the opportunity's flags from them, and the board and path read
  them.
- A field with no picklist rows accepts any value (the validator only checks
  fields that have rows).

## Add a custom field

No code: Settings → Custom fields. Definitions live in
`mod_crm_field_definitions` (`api_name` must match `…__c`), values in the
record's `custom_fields` jsonb. `mergeCustomFields` adds them to forms,
lists (`show_in_list`) and import/export. `mod_crm_validate_custom_fields`
checks type, required and picklist values on client writes.

## Add a list view

Add an entry to `LIST_VIEWS[object]` in `src/data/list-query.ts` (label,
filters, sort). The `mod_crm_list_views` table is not used; saved views
are code-defined. "My …" views need `owned: true` on the object.

## Add a page

1. Add the route to `routes.web` in `module.config.ts`
   (`settings`, `import` must stay before `[object]`, which catches
   everything else), and an export in `src/web/index.ts`.
2. Wrap the page in `CrmShell` (from `src/web/page.tsx`) so it gets the tab
   bar, the scope (`useWorkspaceStatus`) and the no-access states.
3. `pnpm mod sync`.

A menu entry goes under `nav.web[0].children`. Keep `audience: "staff"`
on the group unless you mean to show it to members (they also need access
mode `everyone`).

## Add a record object

Large: a table with the full trigger stack (`*_0_scope`, `*_a_stamp`,
`*_b_protect`, `*_c_picklists`, `*_d_custom_fields`, logic, `*_history`,
`*_outbox`, `*_assigned`), the RLS layers below, `mod_crm_table_for`,
`mod_crm_search`, `mod_crm_timeline`, `mod_crm_set_owner`,
`mod_crm_bulk_update`, the Recycle Bin list in `use-settings.ts`,
`mod_crm_purge`, `drop.sql`, the registry (`CrmObjectKey`, `CRM_OBJECTS`,
`TAB_OBJECTS` if it gets a tab), `LIST_VIEWS`, `crmKeys`. Follow 007 (cases)
as the worked example (012 added cases to the purge and the
`*_b_soft_delete` trigger).

## Add a table

Every scoped table needs, in this order:

```sql
create table public.mod_crm_x (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id)
    on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  …
);
create trigger mod_crm_x_0_scope before insert or update on public.mod_crm_x
  for each row execute function public.mod_crm_fill_scope();
alter table public.mod_crm_x enable row level security;
-- permissive: members (and the "staff…" variant from 006 for the company
-- CRM), then restrictive layers:
create policy "mod_crm_x: access" on public.mod_crm_x as restrictive
  for all to authenticated
  using (public.mod_crm_role(scope_id) is not null)
  with check (public.mod_crm_role(scope_id) is not null);
create policy "mod_crm_x: no anon" on public.mod_crm_x as restrictive
  for all to authenticated
  using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean,
                  false) = false);
```

Then list it in `database.tables` in `module.config.ts`, index its foreign
keys (008 did it for all others), add it to `drop.sql`, regenerate types
and run `pnpm test:rls` and `pnpm db:advisors`. Copy the exact "members"
and "staff…" expressions from 006/007 rather than writing new ones.

## Add a notification

1. In a migration: `mod_notifications_register_category('crm', 'crm.<x>',
…)` (see 007, which registers `crm.record.assigned` and
   `crm.case.assigned`). `drop.sql` already unregisters the module.
2. Emit from a trigger or definer function with `mod_notifications_emit`
   (named arguments, `_source_module => 'crm'`, a `_dedupe_key`), wrapped
   so a failure never blocks the write (`exception when others then`).
3. Respect `mod_crm_member_roles.notification_prefs` the way
   `mod_crm_notify_assignment` does, and skip when
   `mod_crm_setting_on('mod_crm.import')`.
4. Categories have `audience: staff`. If members use the CRM (access mode
   `everyone`), register with an audience that reaches them.

## Add something to the record timeline

From SQL: `mod_crm_log_event(_scope, _kind, _title, _body, _url, _contact,
_account, _lead, _source, _source_id, _at, _data, _opportunity, _case)`
(latest in 007); `(scope_id, source, source_id)` is unique, so re-sending
the same source id is a no-op. Siblings do this from their
own definer functions (`docs/CONNECTORS.md` §3). Then add the kind's icon
and filter group in `src/web/components/timeline.tsx`.

## Let a sibling module hook in

All contracts are in `docs/CONNECTORS.md`; keep it the source of truth and
bump the minor version when you add one.

- Buttons on a record page: the sibling calls
  `mod_crm_register_record_link('<module>', '<object>', '<label>',
'/a/<module>/…/{id}')` from its migration (they appear in the record's ⋯
  menu) and `mod_crm_unregister_module('<module>')` from its `drop.sql`.
- A customer-facing page: the sibling's definer function calls
  `mod_crm_customer_identity()` and checks the result; never let a
  customer read `mod_crm_*` directly.
- Writing CRM rows: inside the sibling's definer function, set
  `perform set_config('mod_crm.internal', 'on', true)` for the transaction.
  Validation and protection then skip, so the sibling must check values.

## Add the dashboard widgets (kit 2.13)

Planned: a staff-only 2x1 pipeline and a 2x2 "my opportunities". In
`module.config.ts`, replace the legacy `widgets` key (a manifest can't have
both) with:

```ts
dashboard: {
  member: [
    { id: "pipeline", title: "Pipeline", web: "CrmPipelineWidget",
      sizes: ["2x1"], audience: "staff", default: { order: 40 } },
    { id: "my-opportunities", title: "My opportunities",
      web: "CrmMyOpportunitiesWidget", sizes: ["2x2"],
      default: { order: 45 } },
  ],
},
```

- Build them with `DashboardWidgetCard` and the existing hooks:
  `useDashboard` (pipeline by stage, as on CRM Home) and `useRecordList`
  with the "My Open Opportunities" view. Both need the scope from
  `useWorkspaceStatus`, which calls `mod_crm_ensure_scope` (a write: it can
  create a CRM). Decide whether a widget should create a CRM before using it.
- Removing `main` drops it from saved layouts; that is fine because it
  renders nothing today.
- The widgets disappear for people `mod_crm_access_ok()` denies. A member
  widget in `everyone` mode shows their own CRM, not the company CRM.
- Draw each size in `wireframes.md` and list them in SKILL.md → Widgets.

## Traps

- **Definer functions bypass every client check.** `mod_crm_protect`,
  `mod_crm_validate_picklists` and `mod_crm_validate_custom_fields` return
  early unless `mod_crm_is_client()`. Inside a SECURITY DEFINER function
  `current_user` is the owner, so any column the function writes from
  caller input is unvalidated. Whitelist columns, or apply caller values
  from an invoker function as 012's `mod_crm_merge` does (the definer part
  lives in `mod_crm_merge_records`).
- **Guard every definer function.** Start the body with
  `mod_crm_internal()`, `mod_crm_role()`/`mod_crm_can()` or an explicit
  staff check. `tests/rls/definer-guards.test.ts` fails on an unguarded
  function unless it is added to `GUARDED_BY_HELPER` with a reason.
  `mod_crm_internal()` is also true for `service_role` and `postgres`.
- **Staff-only settings need the trigger.** The 001 `"mod_crm_settings:
admins update"` policy still lets a CRM admin update settings directly;
  012 narrowed it with a restrictive admin-role policy and the
  `mod_crm_settings_b_guard` trigger. A new column only staff or the
  system may change goes into that trigger, not just an RPC check.
  `mod_crm_member_roles` has no client write policy: use
  `mod_crm_set_member`.
- **Delete is an update.** `useDeleteRecords` sets `deleted_at`; the
  `*_b_soft_delete` triggers (012) require `mod_crm_can(..., 'delete')`
  for it and for restore. A new record table needs the same trigger.
- **Visibility joins back to the record.** `field_history`,
  `activity_events` and `email_messages` have restrictive policies (012)
  that require their records to be readable. A new table that copies
  record data needs the same.
- **The sign-up sync must never fail a sign-up.** Every `mod_crm_on_*`
  handler catches `others` and calls `mod_crm_log_sync_error`. Keep that in
  anything you add on kit tables, and keep `mod_crm_log_sync_error`
  internal-only.
- **Echo loops.** The org → Account sync sets `mod_crm.import = on` so
  `mod_crm_accounts_name_to_org` doesn't rename the workspace back; save and
  restore the previous value (`prev_import`) as 005/010 do. A user's edit to
  a linked record's name/email adds the field to `sync_locked_fields`;
  respect it in new sync code.
- **GUCs are transaction-local.** Always `set_config(…, true)`.
  `mod_crm.converting` lets `mod_crm_convert_lead` set lead conversion
  fields; `mod_crm.adopt_account` names the Account a new workspace adopts.
- **Scope changes are refused.** `mod_crm_fill_scope` rejects a changed
  `scope_id`; move records between CRMs by export and import.
- **One company CRM.** It is a personal CRM (`org_id` null) unless staff
  pick a workspace CRM. Code that assumes `org_id` is set breaks there; use
  `mod_crm_company_scope()`.
- **Case numbers** come from `mod_crm_settings.next_case_number` inside
  `mod_crm_case_logic`; don't set `case_number` yourself.
- **Case comment origin** is reset to `crm` on client writes; only internal
  writes (portal, email) may set `portal`/`email`/`sync`/`api`.
- **Query invalidation.** Mutations call `invalidateRecords(qc)` or
  invalidate `crmKeys.*` in `src/hooks/use-crm.ts`; a new hook that writes
  records must do the same or lists, board and Home go stale.
- **`./admin` is Payload-only.** `src/admin/` can't import `@acme/ui` or
  `cn`; it uses `payload-ui.tsx` and the `SettingsUi` abstraction
  (`settings-ui.tsx`) so the same settings screen renders in both places.
- **Schema-only tables look real.** Rules, webhooks, API keys, outbox,
  report/list-view tables, import jobs and sync tables have no worker
  (SKILL.md → Known gaps). Don't document a feature as working because its
  table exists, and note the outbox fills when a scope has an active rule
  or webhook.
- **Purge coverage.** `mod_crm_purge` lists record tables by hand; a new
  record table with `deleted_at` must be added there or soft-deleted rows
  stay forever.
