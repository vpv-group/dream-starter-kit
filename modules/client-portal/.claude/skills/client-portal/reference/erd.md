# Client portal: data model

Solid arrows are foreign keys (child ──► parent); dotted lines are links by
value that no foreign key enforces. CRM tables (`mod_crm_*`) belong to the
crm module; the portal reads them only inside its definer functions and
writes the four listed in `database.dml`. Columns are listed in
facts.generated.md.

## Settings and who may use the portal

```
┌──────────────────────────────┐   ┌───────────────────────────────┐
│ mod_client_portal_site       │   │ mod_client_portal_site_secrets│
│ PK id = true (one row)       │   │ PK id = true (one row)        │
│ access, tenancy,             │   │ reply_key (HMAC key for       │
│ default_visibility,          │   │ reply-by-email addresses)     │
│ status_labels, features…     │   │ RLS on, no policies           │
│ updated_by ──► profiles      │   └───────────────────────────────┘
└──────────────────────────────┘

                      ┌───────────────────────┐ linked_org_id ┌──────────────┐
                      │ mod_crm_accounts      ├┄┄┄(no FK)┄┄┄┄►│ organizations│
                      │ (crm)                 │               │ (workspaces) │
                      └──▲─────────────────▲──┘               └──────────────┘
          account_id     │                 │ account_id
          (cascade)      │                 │ (set null)
┌────────────────────────┴───┐  ┌──────────┴────────────┐ linked_user_id
│ mod_client_portal_accounts │  │ mod_crm_contacts      ├┄┄┄┄┄┄► profiles
│ PK account_id              │  │ (crm)                 │        (login)
│ enabled, visibility?       │  └──────────▲────────────┘
└────────────────────────────┘             │ contact_id (cascade)
┌────────────────────────────┐             │
│ mod_client_portal_contacts ├─────────────┘
│ PK contact_id              │
│ status: invited | active | │   Both also carry scope_id ──►
│   disabled                 │   mod_crm_settings (cascade), and
│ activated_at, last_seen_at │   enabled_by / invited_by ──► profiles.
└────────────────────────────┘
```

A caller is a client when `mod_crm_customer_identity()` finds a contact in
the company CRM linked to their login, the site's `access` isn't `off`,
their contact isn't `disabled`, and (account tenancy) access is `everyone`,
or their contact is invited/active, or one of their accounts is enabled.
In workspace tenancy their only account is the one linked to their active
workspace (`mod_client_portal_active_account()`), and being a member is the
invitation.

## Tickets (CRM cases) and attachments

```
┌──────────────────────────┐ case_id   ┌──────────────────────────────┐
│ mod_crm_case_comments    ├──────────►│ mod_crm_cases                │
│ (crm) is_published,      │ (cascade) │ (crm) case_number, subject,  │
│ origin: crm | portal |   │           │ status, contact_id,          │
│ email | sync | api,      │           │ account_id, opportunity_id,  │
│ created_by               │           │ owner_id                     │
└────────────▲─────────────┘           └──────▲───────────────▲───────┘
             ┊                                │ case_id       ┊
             ┊                     ┌──────────┴────────────┐  ┊
             ┊                     │ mod_crm_email_messages│  ┊
             ┊                     │ (crm) source 'inbound'│  ┊
             ┊                     └───────────────────────┘  ┊
             ┊ owner_id when owner_type = 'case_comment'      ┊ owner_id when
             ┊ (no FK)                                        ┊ owner_type =
┌────────────┴───────────────────┐                            ┊ 'case' (no FK)
│ mod_client_portal_attachments  ├┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┘
│ owner_type: case | case_comment│
│   | thread | message | quote   │  contact_id ──► mod_crm_contacts (set null)
│ path (object in the bucket)    │  account_id ──► mod_crm_accounts (set null)
│ is_internal, uploaded_by       │  scope_id   ──► mod_crm_settings (cascade)
└────────────────────────────────┘
```

- `owner_type` + `owner_id` point at a case, comment, thread, message or
  quote by value. `contact_id`, `account_id` and `is_internal` are copied
  from the owner at upload and are what RLS checks.
- Bytes live in the private Storage bucket `mod-client-portal` at
  `<scope>/<owner_type>/<owner_id>/<uuid>-<name>`.
- Triggers on CRM tables (all `security definer`, never fail the write):
  `mod_client_portal_case_comments_notify`,
  `mod_client_portal_cases_status_notify`,
  `mod_client_portal_cases_workspace_account` (before insert; files a
  portal case under the workspace account), and the sync triggers below.

## Messages

```
┌──────────────────────────────┐  contact_id (cascade)
│ mod_client_portal_threads    ├──────────────► mod_crm_contacts
│ subject, status: open|closed │  account_id (set null)
│ assigned_to ──► profiles     ├──────────────► mod_crm_accounts
│ case_id ──► mod_crm_cases    │  opportunity_id (set null)
│ last_message_at/_preview/    ├──────────────► mod_crm_opportunities
│   _kind                      │  scope_id (cascade) ──► mod_crm_settings
└──────▲──────────────▲────────┘
       │ thread_id    │ thread_id
       │ cascade      │ cascade
┌──────┴───────────┐ ┌┴─────────────────────────┐
│ mod_client_      │ │ mod_client_portal_reads  │
│ portal_messages  │ │ PK thread_id, user_id    │
│ author_id ──►    │ │ user_id ──► profiles     │
│   profiles       │ │ last_read_at             │
│ author_kind:     │ └──────────────────────────┘
│ client|staff|sys │
│ channel: portal| │
│   email|sync     │
│ is_internal      │
└──────────────────┘
```

Triggers: `…_threads_a_stamp` (scope and account from the contact; frozen
columns on update), `…_threads_opportunity` (the project must belong to the
thread's account), `…_messages_a_stamp` (author, kind, channel and
`is_internal = false` for clients, decided by the database),
`…_messages_after` (thread summary, reopen, assignment, read mark,
notifications, CRM timeline event).

## Quotes

```
┌──────────────────────────────┐ opportunity_id ┌───────────────────────┐
│ mod_client_portal_quotes     ├───(set null)──►│ mod_crm_opportunities │
│ number Q-01001 (sequence)    │                └───────────────────────┘
│ status: draft|sent|accepted| │ contact_id (cascade) ──► mod_crm_contacts
│   declined|expired           │ account_id (set null) ──► mod_crm_accounts
│ currency, valid_until,       │ scope_id (cascade) ──► mod_crm_settings
│ subtotal, discount, tax_rate,│ created_by ──► profiles
│ total, accepted_by_name      │
└──────────────▲───────────────┘
               │ quote_id (cascade)
┌──────────────┴───────────────┐
│ mod_client_portal_quote_lines│
│ position, description,       │
│ quantity, unit_price,        │
│ amount (generated)           │
└──────────────────────────────┘
```

`…_quotes_a_stamp` forces `draft` on insert, fills scope, account,
currency and terms, recomputes `total`, and refuses edits to non-draft
quotes unless internal. `…_quote_lines_total` keeps `subtotal` in step.

## Forms and inbound email

```
┌───────────────────────────────┐  form_id ┄┄► Payload `forms` (cms schema,
│ mod_client_portal_form_routes │              Marketing → Forms; no FK)
│ PK form_id (text)             │
│ show_in_portal, action: case |│
│   opportunity | store         │
│ case_type, case_priority,     │
│ opportunity_stage, title…     │
└───────────────────────────────┘
┌───────────────────────────────┐  routed_id ┄┄► case or thread (no FK)
│ mod_client_portal_            │
│ inbound_emails                │
│ message_id (unique, dedupe)   │
│ status: applied|ignored|      │
│   rejected, reason            │
└───────────────────────────────┘
```

## Sync (contract for adapter modules)

```
┌─────────────────────────┐ provider (cascade) ┌────────────────────────┐
│ mod_client_portal_      ├───────────────────►│ mod_client_portal_     │
│ connections             │                    │ providers (PK slug)    │
│ status, direction,      │                    │ kinds[], settings_href │
│ config, cursor          │                    └────────────────────────┘
└───▲────▲────▲────▲──────┘
    │    │    │    │ connection_id (all cascade)
    │    │    │    └── mod_client_portal_connection_secrets (PK, 1:1)
    │    │    └─────── mod_client_portal_external_links
    │    │               local_kind + local_id ┄┄► case, comment… (no FK)
    │    └──────────── mod_client_portal_sync_outbox (pending changes)
    └───────────────── mod_client_portal_sync_inbound (event dedupe)
                       mod_client_portal_sync_runs (history) too
```

`mod_client_portal_enqueue_sync` (after insert/update/delete on cases, case
comments, threads, messages (no delete) and quotes) adds one outbox row per
active push connection whose provider handles that kind, except the
connection named in `mod_client_portal.sync_connection` (echo suppression).

## Who can see what

| Table                                                                    | Read                                             | Write                                          | Policy / function                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------- | -------------------------------------------------- |
| `mod_client_portal_site`                                                 | signed-in, non-anonymous                         | staff, through `_save_settings`                | `"… read"`, `"… no anon"`                          |
| `mod_client_portal_site_secrets`                                         | nobody                                           | nobody                                         | no policies; definer functions only                |
| `mod_client_portal_accounts`                                             | staff                                            | staff (`_set_account`)                         | `"… staff"`                                        |
| `mod_client_portal_contacts`                                             | staff                                            | staff (`_set_contact`); `_me()` activates      | `"… staff"`                                        |
| `mod_client_portal_attachments`                                          | staff; clients if not internal and `_can_see`    | service role (`_add_attachment`); staff delete | `"… read"`, `"… staff delete"`                     |
| `mod_client_portal_form_routes`                                          | staff; clients if `show_in_portal`, `_access_ok` | staff                                          | `"… read"`, `"… staff write"`                      |
| `mod_client_portal_inbound_emails`                                       | staff                                            | service role (`_apply_inbound_email`)          | `"… staff read"`                                   |
| `mod_client_portal_threads`                                              | `_can_see(contact, account)`                     | clients insert own (messaging on); staff all   | `"… read"`, `"… create"`, `"… staff write/delete"` |
| `mod_client_portal_messages`                                             | staff; clients non-internal, not deleted         | author = caller, thread visible                | `"… read"`, `"… write"`, `"… staff edit"`          |
| `mod_client_portal_reads`                                                | own rows                                         | own rows on visible threads                    | `"… own"`                                          |
| `mod_client_portal_quotes`                                               | staff; clients non-draft and `_can_see`          | staff; clients only via `_respond_quote`       | `"… read"`, `"… staff write"`                      |
| `mod_client_portal_quote_lines`                                          | when the quote is readable                       | staff, draft quotes only                       | `"… read"`, `"… staff write"`                      |
| `providers`, `connections`, `external_links`, `sync_outbox`, `sync_runs` | staff                                            | service role; staff update/delete connections  | `"… staff read"`, `"… staff write/delete"`         |
| `connection_secrets`, `sync_inbound`                                     | nobody                                           | service role                                   | no policies                                        |
| `mod_crm_*` (CRM)                                                        | clients: never directly                          | through portal definer functions               | CRM policies; portal functions bypass them         |

Restrictive policies: `"… no anon"` on site, threads, messages, reads,
accounts, contacts, attachments, form_routes, inbound_emails, quotes and
quote_lines; `"… not in preview"` (insert) on threads and messages. 007
rewrote every policy to call `(select public.mod_client_portal_is_staff())`
so it runs once per statement.

`is_staff()` = `profiles.is_staff`, not anonymous, and not previewing
(member preview or the staff client view header).

## Key SQL functions

Latest body wins: several are replaced in 008–014 with the same signature.

| Function                                         | Called by                         | What it does                                                                                    | Caller check                                         |
| ------------------------------------------------ | --------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `mod_client_portal_identity()`                   | everything                        | Caller as a client: scope, contact, account ids, visibility; preview/client view: accounts only | staff get no row; needs a CRM contact for the login  |
| `mod_client_portal_access_ok()`                  | manifest `access.check`, RLS      | Staff or a client                                                                               | fails closed                                         |
| `mod_client_portal_is_staff()`                   | RLS, functions                    | Staff, not anonymous, not previewing                                                            | —                                                    |
| `mod_client_portal_can_see(contact, account)`    | RLS                               | Staff, own contact, or account with account visibility                                          | —                                                    |
| `mod_client_portal_me()`                         | `usePortalMe`                     | Features, labels, statuses, `client`, `preview`, `staff_view`; activates an invite              | signed in, not anonymous                             |
| `mod_client_portal_cases` / `_case`              | ticket pages                      | Client-safe ticket list/detail; staff branch (014) adds internal notes and account name         | `_assert_client()` or `is_staff` (no CRM role check) |
| `mod_client_portal_create_case`                  | new-ticket sheet, native          | Inserts a `Portal` case as CRM system code, picks an owner, logs a CRM event                    | `_assert_writable`, `_assert_client`                 |
| `mod_client_portal_add_case_comment`             | client reply                      | Published comment, origin `portal`; reopens per settings                                        | same                                                 |
| `mod_client_portal_set_case_open`                | client close/reopen               | Moves to the first closed status or `reply_status`                                              | same                                                 |
| `mod_client_portal_staff_reply`                  | staff ticket page                 | Published reply or internal note as the staff member                                            | `is_staff` and `_staff_sees_case`                    |
| `mod_client_portal_staff_set_case_open`          | staff ticket page                 | Close / reopen                                                                                  | same                                                 |
| `mod_client_portal_threads_with_unread`          | Messages                          | Threads with per-caller unread counts (security invoker, RLS decides)                           | RLS                                                  |
| `mod_client_portal_thread_to_case`               | staff "Make a case"               | Case from a conversation's non-internal messages; links the thread                              | `is_staff`                                           |
| `mod_client_portal_send_quote`                   | staff quote editor                | draft → sent, `valid_until`, notifies, CRM event                                                | `is_staff`                                           |
| `mod_client_portal_respond_quote`                | client quote page                 | Accept (typed name) or decline; expires late ones; moves the opportunity to the accept stage    | `_assert_writable`, `_assert_client`                 |
| `mod_client_portal_submit_form`                  | `POST /forms/submit`              | Case, opportunity, or nothing, per the form route; CRM event                                    | same, and `forms_enabled`                            |
| `mod_client_portal_request_quote`                | `/a/quotes/request`               | Opportunity "Quote request: …" in the first open stage                                          | same, and `quotes_enabled`                           |
| `mod_client_portal_authorize_upload`             | `POST /files/upload`              | Where a file may go and whether it's internal                                                   | staff, or a client who can see the owner             |
| `mod_client_portal_add_attachment`               | `POST /files/upload`              | Records the stored file                                                                         | service role                                         |
| `mod_client_portal_apply_inbound_email`          | `POST /email/inbound`             | Dedupe, verify address and sender, comment + CRM email, message, or Email-to-Case; logs         | not `authenticated`/`anon`                           |
| `mod_client_portal_reply_address` / `_parse_…`   | triggers, `_case`, inbound        | Signed `<local>+<c                                                                              | t>.<id>.<sig>@<domain>` (HMAC-SHA256, 16 hex)        | 008 guards |
| `mod_client_portal_save_settings`                | AdminSettings                     | Allow-listed patch of the site row; locks Projects mode for workspace tenancy                   | staff or internal                                    |
| `mod_client_portal_set_account` / `_set_contact` | access page, `POST /staff/access` | Open an account, invite/disable a contact                                                       | `is_staff`                                           |
| `mod_client_portal_create_client_workspace`      | `POST /staff/client-workspace`    | Workspace adopting the account (`staff_create_workspace`), opens the portal for it              | `is_staff`                                           |
| `mod_client_portal_create_opportunity_project`   | `POST /staff/opportunity-project` | Projects' linked project in the account's workspace                                             | `is_staff`                                           |
| `mod_client_portal_consistency()`                | `GET /staff/consistency`          | Drift between workspaces, accounts, threads and projects                                        | `is_staff`                                           |
| `mod_client_portal_staff_view()`                 | `_previewing`, `_view_accounts`   | Reads `x-client-portal-view` from `request.headers` for staff                                   | staff only, else null                                |
| `mod_client_portal_sync_*`, `_register_provider` | adapters                          | Claim/complete outbox, link, apply external changes; registry                                   | service role / not API roles                         |
| `mod_client_portal_kit_housekeeping()`           | kit `private.run_housekeeping()`  | Runs `_housekeeping()` as service role, prunes processed outbox                                 | not `authenticated`/`anon`; API execute revoked      |

## Scheduled jobs and housekeeping

- **Self-registered:** 007 calls
  `kit_register_housekeeping('public.mod_client_portal_kit_housekeeping',
'client-portal')`. The kit's `kit-housekeeping` pg_cron job runs it hourly
  (at :17) inside the database, no HTTP. It expires `sent` quotes past
  `valid_until`, deletes `sync_inbound` rows older than 30 days, inbound
  email logs older than 90 days, and processed outbox rows older than 7
  days (10k per run). `drop.sql` calls `kit_unregister_housekeeping`.
- **Manual route:** `POST /api/mod/client-portal/cron/housekeeping` with
  `Authorization: Bearer $CRON_SECRET` runs `_housekeeping()` (without the
  outbox prune). Nothing schedules it; the README still tells you to.
- No `kit_register_app_schedule` job. Sync adapters schedule their own push
  and pull routes.
- Never purged: messages, threads, quotes, attachments (rows and files),
  sync runs, unprocessed outbox rows that hit 10 attempts.
