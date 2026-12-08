# CRM: data model

Read from `supabase/migrations/001`–`012`. Functions are redefined in later
migrations; the newest definition wins (for example `mod_crm_role` in 006,
`mod_crm_timeline`, `mod_crm_search` and `mod_crm_notify_assignment` in 007,
`mod_crm_ensure_account` and `mod_crm_link_membership` in 010,
`mod_crm_timeline`, `mod_crm_search`, `mod_crm_merge`, `mod_crm_log_event`,
`mod_crm_audit`, `mod_crm_delete_person`, `mod_crm_purge` and `mod_crm_stamp`
in 012). Field-level
detail, with Salesforce and HubSpot names, is in `docs/FIELDS.md`.

Conventions in every diagram below:

- Every scoped table has `scope_id → mod_crm_settings.scope_id` (on delete
  cascade), plus `org_id → organizations` and `user_id → profiles`, both
  filled by the `*_0_scope` trigger (`mod_crm_fill_scope`). These arrows are
  not drawn.
- Lookups between records are composite `(scope_id, x_id) → (scope_id, id)`
  foreign keys, so a record can only point inside its own CRM.
- Record tables share: `owner_id`, `created_by`, `updated_by`, `deleted_at`
  (soft delete), `custom_fields jsonb`, `is_sample`, `sf_id`,
  `hs_object_id`, `hs_properties`.
- `(sd)` = on delete set null, `(c)` = on delete cascade.

## 1. Scopes, access and configuration

```
┌───────────────────────────┐        ┌───────────────────────────┐
│ mod_crm_site  (1 row)     │        │ mod_crm_member_roles      │
│ id = true                 │        │ scope_id (c), user_id     │
│ access staff|everyone     │        │ role admin|manager|rep|   │
└───────────────────────────┘        │      read_only | null     │
                                     │ notification_prefs jsonb  │
┌───────────────────────────┐  1   * └───────────────────────────┘
│ mod_crm_settings          │──────────────────┘
│ scope_id PK (= org id or  │
│   user id)                │  1   * ┌───────────────────────────┐
│ org_id | user_id          │────────│ mod_crm_pipelines         │
│ receives_signups (≤1 row) │        │ name, object, is_default  │
│ employee_domains[]        │        └─────────────┬─────────────┘
│ currency_iso_code,        │                      │ 1
│ fiscal_year_start_month   │                      │ *
│   quarterly_target        │  1   * ┌─────────────┴─────────────┐
│ default_owner_id          │────────│ mod_crm_picklist_values   │
│ visibility jsonb          │        │ object, field, value,     │
│ retention_days            │        │ label, sort_order,        │
│ log_email_bodies          │        │ is_active, is_default,    │
│ next_case_number          │        │ is_closed, is_won,        │
│ (unused: tab_config,      │        │ probability, pipeline_id  │
│  form_capture, google_    │        └───────────────────────────┘
│  sync_mode, ai_enabled,   │  1   * ┌───────────────────────────┐
│  template, hs_portal_id,  │────────│ mod_crm_field_definitions │
│  round_robin_*)           │        │ object, api_name (…__c),  │
└───────────────────────────┘        │ label, type, section      │
                                     └───────────────────────────┘
```

## 2. Core records

```
      ┌───────────────────────────────────────────────────────────────┐
      │ mod_crm_accounts                                              │
      │ name, type, industry, website, annual_revenue,                │
      │ billing_street… (address), is_person_account                  │
      │ linked_org_id → organizations; billing_plan/status/mrr        │
      │ parent_id (sd) → accounts; person_contact_id (sd)             │
      │ sync_locked_fields[]                                          │
      └─────▲─────────────────────────▲─────────────────────────▲─────┘
            │ account_id (sd), all three                        │
┌───────────┴───────────┐ ┌───────────┴───────────┐ ┌───────────┴───────────┐
│ mod_crm_contacts      │ │ mod_crm_opportunities │ │ mod_crm_cases (007)   │
│ first/last_name,      │ │ name, stage_name,     │ │ case_number, status,  │
│ email, title, phone   │ │ amount, close_date,   │ │ priority, origin,     │
│ linked_user_id →      │ │ probability,          │ │ subject,              │
│   profiles            │ │ is_won, is_closed,    │ │ description,          │
│ reports_to_id (sd)    │ │ forecast_category,    │ │ is_escalated,         │
│ signed_up_at,         │ │ push_count,           │ │ supplied_* (portal)   │
│ account_deleted,      │ │ is_private,           │ │ contact_id (sd),      │
│ billing_plan/mrr…     │ │ pipeline_id (sd),     │ │ parent_id (sd),       │
│ sync_locked_fields[]  │ │ contact_id (sd)       │ │ opportunity_id (010)  │
└───────────────────────┘ └───────────────────────┘ └───────────────────────┘

┌──────────────────────┐   ┌──────────────────────────┐
│ mod_crm_leads        │   │ mod_crm_case_comments    │
│ first/last_name,     │   │ case_id (c) → cases      │
│ company, email,      │   │ comment_body,            │
│ status, rating,      │   │ is_published (client     │
│ lead_source,         │   │   sees it in portal),    │
│ is_unread_by_owner,  │   │ origin crm|portal|email| │
│ is_converted,        │   │   sync|api               │
│ converted_account_id,│   └──────────────────────────┘
│ converted_contact_id,│
│ converted_opportunity│
│ _id (all sd)         │
└──────────────────────┘
```

Cases point at `contact_id`, `account_id` and (since 010) `opportunity_id`,
all set null on delete; the `mod_crm_case_opportunity` trigger requires the
opportunity's Account to match the case's. A case's Account is filled from
its Contact (`mod_crm_case_logic`). Case numbers come from
`mod_crm_settings.next_case_number`, unique per scope.

## 3. Activities, links and timeline

```
 lead_id / contact_id / account_id / opportunity_id   (all (c), optional)
        │                │                 │                │
┌───────┴──────┐ ┌───────┴──────┐ ┌────────┴─────┐ ┌────────┴──────────┐
│mod_crm_tasks │ │mod_crm_events│ │mod_crm_notes │ │mod_crm_email_     │
│subject,status│ │subject, start│ │title, body   │ │messages           │
│priority,     │ │/end_date_time│ │(markdown)    │ │subject, from/to,  │
│activity_date,│ │location,     │ │              │ │body, source       │
│is_closed     │ │is_private    │ │              │ │(auth|sync|portal| │
│(no case_id)  │ │              │ │              │ │inbound…), case_id │
└───────┬──────┘ └───────┬──────┘ └───────┬──────┘ └────────┬──────────┘
        └────────────────┴─────┬──────────┴─────────────────┘
                               ▼ kept in sync by trigger
                ┌─────────────────────────────────┐
                │ mod_crm_activity_relations      │
                │ activity_type task|event|note|  │
                │   email, activity_id,           │
                │ record_object, record_id        │
                └─────────────────────────────────┘

┌─────────────────────────────┐   ┌─────────────────────────────────┐
│ mod_crm_associations        │   │ mod_crm_activity_events         │
│ from_object/from_id →       │   │ kind, title, body, url,         │
│ to_object/to_id, label,     │   │ occurred_at, contact/account/   │
│ is_primary, source          │   │ lead/opportunity/case_id,       │
│ (record ↔ record, any pair  │   │ source + source_id (unique)     │
│  of account/contact/lead/   │   │ sign-ups, sign-ins, product     │
│  opportunity)               │   │ notifications, billing, siblings│
└─────────────────────────────┘   └─────────────────────────────────┘

┌─────────────────────────────┐   ┌─────────────────────────────────┐
│ mod_crm_field_history       │   │ mod_crm_recent_items            │
│ object, record_id, field,   │   │ user_id, object, record_id,     │
│ old/new_value, changed_by   │   │ viewed_at (own rows only)       │
└─────────────────────────────┘   └─────────────────────────────────┘
```

`mod_crm_timeline(_object, _id, …)` merges tasks, events, notes, emails,
activity events and field history for one record.

## 4. Admin, audit, privacy

```
┌──────────────────────────┐ ┌──────────────────────────┐
│ mod_crm_audit_log        │ │ mod_crm_tombstones       │
│ actor_id, action, object,│ │ (scope_id, email) PK     │
│ record_id, detail jsonb  │ │ written by delete_person,│
│ (import, export, merge,  │ │ read by ensure_contact   │
│  convert, member, …)     │ │ (not by CSV import)      │
└──────────────────────────┘ └──────────────────────────┘
┌──────────────────────────┐ ┌──────────────────────────┐
│ mod_crm_sync_errors      │ │ mod_crm_record_links     │
│ source, details; no      │ │ (007, not scoped)        │
│ scope; written by the    │ │ module, object, label,   │
│ on_* handlers; no        │ │ href_template ({id}),    │
│ policies; never read     │ │ icon, sort_order         │
└──────────────────────────┘ └──────────────────────────┘
```

## 5. Schema only (no code reads or processes these)

```
┌──────────────────┐ 1  * ┌──────────────────────┐
│ mod_crm_rules    │──────│ mod_crm_rule_runs    │
└──────────────────┘      └──────────────────────┘
┌──────────────────┐ 1  * ┌──────────────────────┐
│ mod_crm_webhooks │──────│ mod_crm_webhook_     │
└──────────────────┘      │ deliveries           │
┌──────────────────┐      └──────────────────────┘
│ mod_crm_outbox   │  written by mod_crm_enqueue_change only when the
│ object, op, row  │  scope has an active rule or webhook; nothing
│ processed_at     │  processes it; purge removes processed rows only
└──────────────────┘
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│ mod_crm_api_keys │ │ mod_crm_list_    │ │ mod_crm_reports  │
│                  │ │ views            │ │ (run_report has  │
│                  │ │ (UI uses code    │ │  no UI caller)   │
│                  │ │  LIST_VIEWS)     │ │                  │
└──────────────────┘ └──────────────────┘ └──────────────────┘
┌──────────────────┐ 1  * ┌──────────────────────┐
│ mod_crm_import_  │──────│ mod_crm_import_rows  │  import runs in the
│ jobs             │      └──────────────────────┘  browser instead
└──────────────────┘      ┌──────────────────────┐
                          │ mod_crm_job_runs     │
                          └──────────────────────┘
Google mailbox/calendar sync (planned, docs/UPGRADE.md):
┌──────────────────┐ 1  1 ┌──────────────────────┐
│ mod_crm_sync_    │──────│ mod_crm_sync_secrets │  no policies
│ connections      │ 1  * ├──────────────────────┤
│ (per user)       │──────│ mod_crm_sync_runs    │
│                  │ 1  * ├──────────────────────┤
│                  │──────│ mod_crm_sync_items   │ → email_messages,
└──────────────────┘      └──────────────────────┘   events (c)
┌──────────────────┐
│ mod_crm_         │  rows come from mod_crm_register_connector();
│ connectors       │  no UI lists them
└──────────────────┘
Views (security_invoker, no UI reads them):
  mod_crm_pipeline_by_stage, mod_crm_leads_by_source,
  mod_crm_closed_won_by_period
```

## Who can see what (RLS)

Every policy below is permissive; on top, almost every table has two
restrictive policies, `"<t>: access"` (`mod_crm_role(scope_id) is not
null`) and `"<t>: no anon"` (JWT `is_anonymous` is not true). So nobody
reads anything in a CRM where `mod_crm_role` is null, whatever the
permissive policy says.

`mod_crm_role(scope)` (006, final version):

| Caller                                                           | Role                              |
| ---------------------------------------------------------------- | --------------------------------- |
| `mod_crm_access_ok()` false (non-staff in staff mode, anonymous) | null                              |
| staff, company CRM                                               | `member_roles.role`, else `admin` |
| anyone else, staff mode                                          | null                              |
| everyone mode, own personal CRM                                  | `admin`                           |
| everyone mode, workspace owner/admin                             | `admin`                           |
| everyone mode, other workspace member                            | override, else `rep`              |

`mod_crm_can(scope, object, action, owner)`: admin and manager can do
anything; `read_only` can only read; others follow the object's visibility
in `mod_crm_settings.visibility` (`public_rw` default, `public_ro`,
`private` = own records only). `delete` is owner only for reps.

| Tables                                                                        | Read                                                                | Write                                                                                       |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `settings`                                                                    | members                                                             | CRM admin role (restrictive, 012); company CRM: staff only; `receives_signups` only via RPC |
| `member_roles`                                                                | members                                                             | RPC `mod_crm_set_member` only (no write policy since 012)                                   |
| `pipelines`, `picklist_values`, `field_definitions`                           | members                                                             | CRM admin role (restrictive, 012)                                                           |
| accounts, contacts, leads, opportunities, cases, tasks, events, notes         | `mod_crm_can` read; soft-deleted rows only to owner, admin, manager | `mod_crm_can` create / write / delete                                                       |
| opportunities, events                                                         | + restrictive: `is_private` rows only to owner, admin, manager      |                                                                                             |
| `case_comments`                                                               | not deleted, and the case is readable                               | insert: rep and up, case readable; update/delete: author, admin, manager                    |
| `activity_relations`, `associations`                                          | members                                                             | rep and up (no check on the linked records)                                                 |
| `email_messages`                                                              | members (not deleted), linked records readable (012)                | insert via triggers; CRM admin deletes                                                      |
| `activity_events`, `field_history`                                            | members, linked record(s) readable (012)                            | triggers and definer RPCs only                                                              |
| `recent_items`, `list_views`, `reports`                                       | own rows                                                            | own rows                                                                                    |
| `audit_log`, `job_runs`, `outbox`, `tombstones`                               | CRM admin                                                           | definer code only                                                                           |
| `webhooks`, `api_keys`, `rules`                                               | CRM admin                                                           | CRM admin                                                                                   |
| `import_jobs`, `import_rows`, `rule_runs`, `webhook_deliveries`, `sync_items` | members                                                             | none                                                                                        |
| `sync_connections`, `sync_runs`                                               | own (and `access_ok`)                                               | none                                                                                        |
| `sync_secrets`, `sync_errors`                                                 | nobody (RLS on, no policy)                                          | definer code only                                                                           |
| `connectors`, `record_links`                                                  | `mod_crm_access_ok()`                                               | register functions (internal only)                                                          |
| `mod_crm_site`                                                                | any authenticated session                                           | `mod_crm_set_access` (staff)                                                                |

The 001 permissive "admins update" policy on `settings` is still there, but
012 adds a restrictive `mod_crm_role() = 'admin'` policy and the
`mod_crm_settings_b_guard` trigger (no client change of `receives_signups`,
scope ids or `next_case_number`; company CRM settings are staff-only). 012
dropped both write policies on `member_roles`. Setting or clearing
`deleted_at` on a record needs `mod_crm_can(..., 'delete')`
(`*_b_soft_delete` triggers).

## Key SQL functions

Definer (`sd`) or invoker (`inv`). Every definer function guards its
caller; `tests/rls/definer-guards.test.ts` checks this.

| Function                                                                                  | Kind | Caller check / what it does                                                                                                                                             |
| ----------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mod_crm_access_ok()`                                                                     | sd   | The manifest's `access.check`: staff, or mode `everyone` and not anonymous                                                                                              |
| `mod_crm_role(scope)`, `mod_crm_can(…)`                                                   | sd   | The gates above                                                                                                                                                         |
| `mod_crm_internal()`                                                                      | inv  | True when `mod_crm.internal = on` or the role is not a client                                                                                                           |
| `mod_crm_is_client()`                                                                     | inv  | `current_user in (authenticated, anon)`; validators and protect use it                                                                                                  |
| `mod_crm_ensure_scope(_org)`                                                              | sd   | Opens the CRM for the caller: company CRM for staff (adopts their personal CRM the first time), else workspace/personal; seeds picklists; returns role, company, access |
| `mod_crm_set_access(mode)`                                                                | sd   | Staff only                                                                                                                                                              |
| `mod_crm_set_operator_crm(scope, on)`                                                     | sd   | Staff and CRM admin                                                                                                                                                     |
| `mod_crm_set_member(scope, user, role, prefs)`                                            | sd   | CRM admin; staff in the company CRM                                                                                                                                     |
| `mod_crm_convert_lead(…)`                                                                 | inv  | Creates Account/Contact/Opportunity under RLS (`mod_crm.converting`)                                                                                                    |
| `mod_crm_set_owner`, `mod_crm_bulk_update`                                                | inv  | Member check; bulk fields whitelisted; RLS decides per row                                                                                                              |
| `mod_crm_search(q)`, `mod_crm_timeline(…)`, `mod_crm_dashboard(…)`                        | inv  | Read under RLS                                                                                                                                                          |
| `mod_crm_mark_viewed`                                                                     | inv  | `recent_items`                                                                                                                                                          |
| `mod_crm_log_event(…, _case)`                                                             | sd   | Internal, or rep and up on records the caller can read                                                                                                                  |
| `mod_crm_audit`                                                                           | sd   | Internal or any role from CRM code; called directly only `import` (rep and up) and `export.all`                                                                         |
| `mod_crm_merge(object, master, losers, values)`                                           | inv  | Calls `mod_crm_merge_records` (sd: write on master, delete on losers, one or more), then applies `values` as the caller; no UI caller                                   |
| `mod_crm_delete_person(object, id)`                                                       | sd   | CRM admin; contact or lead: deletes the person and their activity, writes a tombstone; no UI caller                                                                     |
| `mod_crm_backfill_signups(scope)`                                                         | sd   | Internal or admin of a sign-up CRM; Settings → Data                                                                                                                     |
| `mod_crm_refresh_billing(scope)`                                                          | sd   | CRM admin; reads `mod_billing_*` if present                                                                                                                             |
| `mod_crm_load_sample_data`, `mod_crm_remove_sample_data`                                  | inv  | CRM admin                                                                                                                                                               |
| `mod_crm_purge(scope)`                                                                    | sd   | CRM admin, or internal (null scope = all); Recycle Bin and retention                                                                                                    |
| `mod_crm_housekeeping()`                                                                  | sd   | Internal; runs `mod_crm_purge` for every scope                                                                                                                          |
| `mod_crm_customer_identity()`                                                             | sd   | The caller's own Contact and Accounts in the company CRM (for siblings)                                                                                                 |
| `mod_crm_register_record_link`, `mod_crm_unregister_module`, `mod_crm_register_connector` | sd   | Internal only (sibling migrations)                                                                                                                                      |
| `mod_crm_run_report`, `mod_crm_round_robin_next`, `mod_crm_sync_claim`                    | –    | No caller in the module                                                                                                                                                 |

BEFORE triggers on record tables run in name order: `*_0_scope`
(fill_scope), `*_a_stamp` (owner, updated_by), `*_b_protect`,
`*_c_picklists`, `*_d_custom_fields`, `*_e_logic` (opportunity, lead, task,
event, case), and for cases `*_f_opportunity`. AFTER triggers: `*_history`
(`mod_crm_track_history`), `*_outbox` (`mod_crm_enqueue_change`),
`*_relations` (activity relations), `*_assigned` (notification) and
`mod_crm_accounts_name_to_org` (010).

Triggers on kit tables (company CRM only, errors go to
`mod_crm_sync_errors`): `profiles` insert/update (Contact) and before delete
(mark `account_deleted`); `organizations` (Account, rename both ways via
`staff_rename_workspace`); `memberships` and role changes (association with
a role label); `auth_events` (sign-in events, auth emails as
`email_messages`); `mod_notifications` (timeline item per non-`crm.*`
notification).

## Scheduled jobs

No cron route and no app schedule. One kit housekeeping job:

| Job                      | When                                                                   | Does                                                                                                                                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mod_crm_housekeeping()` | hourly, via `kit_register_housekeeping` (kit ≥ 2.5, registered in 008) | `mod_crm_purge` per scope: hard-deletes soft-deleted tasks, events, notes, opportunities, leads, contacts, accounts, cases and case comments after 30 days; auth emails and sign-in events older than `retention_days`; processed outbox rows after 7 days |

Manual only: Settings → Data → "Sync existing sign-ups"
(`mod_crm_backfill_signups`), "Refresh billing", "Apply retention now".
