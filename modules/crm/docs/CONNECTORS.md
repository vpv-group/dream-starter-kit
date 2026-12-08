# Building on the CRM: contracts for sibling modules

Other modules can extend the CRM without changing its tables or code:
connectors (Salesforce, HubSpot), the client portal, and anything else a
team adds. This page lists what the CRM promises them. These contracts follow
semver: a breaking change needs a major version.

A sibling module declares the dependency in its manifest:

```ts
requires: ["crm", "notifications"],
database: {
  dml: [/* the mod_crm_* tables it writes, e.g. "mod_crm_cases" */],
  triggersOn: [/* the mod_crm_* tables it attaches triggers to */],
},
```

## 1. Access model

The CRM is **staff only** by default (see the README). Non-staff users get no
rows from any `mod_crm_*` table. A restrictive RLS policy enforces this, so
customer-facing modules **never** read CRM tables as the customer. Instead
they use:

- **SECURITY DEFINER functions of their own** (`set search_path = ''`). Each
  function resolves the caller with `mod_crm_customer_identity()` and filters
  everything it returns by those ids.
- **Service-role server code**, which counts as internal for the CRM's checks.

## 2. Customer identity: `mod_crm_customer_identity()`

```sql
select * from public.mod_crm_customer_identity();
-- scope_id     the company CRM
-- contact_id   the caller's Contact (linked_user_id = auth.uid())
-- account_ids  the Accounts of the caller's workspaces (linked_org_id) + the Contact's own Account
```

- It returns **no row** in these cases:
  - there is no company CRM yet;
  - the caller has no Contact (staff and employees are never Contacts);
  - the caller is anonymous.
- The sign-up sync keeps both links current (`005_signup_sync.sql`).

## 3. Writing CRM rows from a sibling's definer function

A sibling's definer function may write CRM rows as system code by turning on
the transaction-local flag. Restore the caller's value afterwards:

```sql
declare prev text := coalesce(current_setting('mod_crm.internal', true), '');
begin
  perform set_config('mod_crm.internal', 'on', true);
  insert into public.mod_crm_cases (scope_id, subject, contact_id, origin, ...) values (...);
  perform set_config('mod_crm.internal', prev, true);
```

- The CRM's triggers still run: stamps, picklist validation, case numbering,
  closed-state derivation, field history, outbox and assignment
  notifications.
- `mod_crm_case_comments.origin` (`portal`, `email`, `sync`, `api`) is
  honoured only for internal writes. Client sessions always get `crm`.
- Clients can't set GUCs over PostgREST, so only your definer functions
  (and server code) can turn the flag on. Never let a client choose ids that
  bypass your own identity checks.

### Linking a workspace to an Account (1.4)

A customer's workspace and its CRM Account are one thing
(`mod_crm_accounts.linked_org_id`, unique per CRM). The sign-up sync links
them when the workspace appears, and **adopts** an existing Account instead
of making a duplicate:

1. the Account named in the transaction-local `mod_crm.adopt_account`
   setting, when it's in the company CRM, unlinked and not deleted. Set it in
   the same transaction that creates the workspace (e.g. a definer function
   that calls the kit's `staff_create_workspace()`):

   ```sql
   perform set_config('mod_crm.adopt_account', _account::text, true);
   _org := public.staff_create_workspace(_name);
   ```

2. otherwise the ONE unlinked Account whose `hs_domain` or website matches
   the workspace's website, or its owner's company email domain (free mail
   and employee domains never match). With two or more, it makes a new one.

A workspace with no owner yet (kit ≥ 2.11, set up by staff) is a customer.
Renaming a linked Account in the CRM renames the workspace (through the kit's
`staff_rename_workspace()`, kit ≥ 2.11, as the acting user), and a membership
role change relabels the contact ↔ Account association. A deleted Account
drops out of `mod_crm_customer_identity()`'s `account_ids`, so customer
modules stop showing it.

## 4. Cases and comments (1.2)

- `mod_crm_cases`: Salesforce `Case`; HubSpot `tickets`. Since 1.4 a case
  may name an `opportunity_id` (the deal or engagement it's about); it must
  belong to the case's Account (a case with no Account takes the
  Opportunity's), else the write fails with `23514`. Fields are in
  [FIELDS.md](./FIELDS.md) §9, plus `labels text[]`, with values from the
  `case.labels` picklist.
- Derived columns that only the CRM sets:
  - `case_number`, a per-CRM counter (`00001000`);
  - `is_closed`, `closed_date` and `is_closed_on_create`, from the status
    picklist's closed flag.
- `mod_crm_case_comments.is_published`: Salesforce `IsPublished`. **True means
  the customer may see the comment.** Customer-facing modules show only
  published comments.
- `mod_crm_email_messages.case_id`: case email. `source` takes `portal` or
  `inbound` for mail a sibling records.
- `mod_crm_activity_events.case_id` with `mod_crm_log_event(..., _case => id)`
  adds system items (for example "Customer viewed the case") to a case's
  timeline.

### Client tasks (1.5)

Two checkboxes on `mod_crm_tasks` (both `not null default false`) let staff
share tasks with the customer. The task's `owner_id` (`OwnerId`) stays the
internal owner and `contact_id` (`WhoId`) names the client contact.

- `visible_to_client` (`Visible_to_Client__c`): **true means the customer may
  see the task.** Customer-facing modules show only visible, not-deleted tasks
  of the customer's contact or Account, read through their own definer
  functions (§1).
- `assigned_to_client` (`Assigned_to_Client__c`): **the customer owes the
  action item**, as opposed to a task merely about them. A trigger
  (`mod_crm_tasks_f_client`) checks `visible_to_client` whenever this is
  checked, so an assigned task is always visible.

A sibling that lets the customer complete a task writes `status` as system
code (§3); `mod_crm_task_logic()` then derives `is_closed` and
`completed_date_time` as for any other update.

## 5. Record links: `mod_crm_record_links`

Buttons a sibling adds to the **More** menu on record pages. The CRM doesn't
need to know about the module.

```sql
-- In your migration:
select public.mod_crm_register_record_link(
  'client-portal', 'contact', 'Portal access',
  '/a/portal/access?contact={id}', 'IconLifebuoy', 10);
-- In your drop.sql (also removes your connector row):
select public.mod_crm_unregister_module('client-portal');
```

- Templates are app paths. `{id}` and `{object}` are filled in.
- Only staff with CRM access can read the links.

## 6. Connector discovery: `mod_crm_connectors`

Register with `mod_crm_register_connector(slug, name, description,
settings_href, icon)` so the module appears in the CRM's settings. The same
`mod_crm_unregister_module(slug)` call removes it.

## 7. Notifications

The CRM emits through the notifications module's producer contract
(notifications ≥ 1.1, kit ≥ 2.3):

| Category              | Audience | When                                    |
| --------------------- | -------- | --------------------------------------- |
| `crm.record.assigned` | staff    | A record or task is assigned to someone |
| `crm.case.assigned`   | staff    | A case is assigned to someone           |

Siblings register their own categories (`<module>.…`) and emit with
`mod_notifications_emit` (SQL) or `notify()` (TypeScript). They never write
`mod_notifications` rows directly.

## 8. Settings UI: `@acme/mod-crm/admin-ui`

A sibling's settings page in `/admin` can match the CRM's Payload-styled
settings. Import `SettingsUi`, `SettingsUiProvider`, `payloadSettingsUi`,
`PAYLOAD_SCOPE_CLASS`, `PAYLOAD_SCOPE_CSS` and `PayloadToaster`, then write
the screen once against `useSettingsUi()`.

## 9. Live sync connectors (Salesforce, HubSpot)

Per [UPGRADE.md](./UPGRADE.md): `crm-salesforce` and `crm-hubspot` are
separate modules with `requires: ["crm"]` and their own
`mod_crm_<vendor>_*` tables. They map through the registry (`sfApiName`,
`hubspot`) and the `sf_*` / `hs_*` columns, and never change CRM tables.
Cases sync with Salesforce Case and HubSpot tickets through those columns.
Project-management sync (Linear, GitHub, …) of cases belongs to the client
portal's provider interface.
