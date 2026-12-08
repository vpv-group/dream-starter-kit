# Client portal: extending it

Migrations go up to `015_quote_request.sql`, so the next one is `016_<what>.sql`.
Never edit a shipped migration. After any change:
`pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs client-portal`,
then `pnpm --filter @acme/mod-client-portal test` (the RLS and definer-guard
tests need the local database).

## Recipes

### Add a column

1. `016_<what>.sql`: `alter table public.mod_client_portal_<table> add column
if not exists … ;`. Keep it nullable (or give it a default) so the previous
   release's code still inserts.
2. Clients rarely read portal tables directly: most pages read definer
   functions that build JSON (`mod_client_portal_cases`, `_case`, `_threads`,
   `_quote`…). Add the field to the function's `jsonb_build_object` (see
   "Change a client-facing function" below), not only to the table.
3. Update the validator in `src/validators/portal.ts`, the hook in
   `src/hooks/use-portal.ts`, and the page in `src/web/views/` (and
   `src/native/screens.tsx` if native shows it).
4. If the column holds something clients must not see, check the RLS policy
   in the "Who can see what" table in erd.md still holds.

### Change a client-facing function

Every `mod_client_portal_*` function a client calls is `security definer`.

1. Start from the live body, not the file that first created it. 012
   rewrote every function containing `/a/client-portal/` in place with
   `pg_get_functiondef`, so the text in 002, 003 and 011 still has the old
   paths. Take the latest `create or replace` in the migrations (grep
   `function public.mod_client_portal_<name>(` and use the last file), then
   swap the paths the way 012 does: staff quotes to `/a/portal/quotes/`,
   staff pages to `/a/messages/`, the rest to `/a/`.
2. `create or replace` in a new migration with the same signature. A
   changed return type or argument list needs `drop function` first, then
   `grant execute` again (to `authenticated` only, never `anon`).
3. Keep the caller check at the top: `mod_client_portal_identity()` for
   clients, `mod_client_portal_is_staff()` for staff, and
   `mod_client_portal_assert_writable()` before any write so previews and
   the staff client view stay read-only.
4. A new function must check its caller, or be added to
   `GUARDED_BY_HELPER` in `tests/rls/definer-guards.test.ts` with the reason.
   That test fails for any definer function it can't account for.

### Add a setting

1. `016_<what>.sql`: `alter table public.mod_client_portal_site add column …
default …;` (one row, `id = true`).
2. Re-create `mod_client_portal_save_settings` (latest body in
   `010_workspaces.sql`) with the key added to `allowed` and to the
   `update … set` list. Without that the admin page gets "Unknown setting".
3. If clients need it, add it to the settings the portal returns to them
   (the payload of `mod_client_portal_me`, latest body in
   `013_staff_client_view.sql`) and to `PortalMe` in `src/types.ts`.
4. Add the control to the right section of `src/admin/index.tsx` (Access,
   Tickets, Messages & email, Forms & quotes, Integrations). It saves on
   change through `useSavePortalSettings`.

### Add a notification category

1. `016_<what>.sql`: `select public.mod_notifications_register_category(
'client-portal.<area>.<event>', 'client-portal', '<label>', '<description>',
'client' | 'staff' | 'everyone', array['in_app','push','email'],
<transactional>);`
2. Emit it with `perform public.mod_notifications_emit(…)` from a trigger.
   From a definer function that isn't a trigger, wrap the call:
   `perform set_config('mod_notifications.emit', 'on', true);` before and
   `perform set_config('mod_notifications.emit', '', true);` after (see
   `003_messaging_quotes_forms.sql:597`). From TypeScript use `notify()` in
   `src/server/`.
3. Add it to `CATEGORIES` in `src/notifications/categories.ts` with the same
   key, label, audience and channels.
4. Add a row to `docs/NOTIFICATIONS.md` and to the table in SKILL.md.
   `drop.sql` already removes every category with
   `mod_notifications_unregister_module('client-portal')`.
5. Links in the payload use the current paths (`/a/tickets/<id>`,
   `/a/messages/<id>`, `/a/quotes/<id>`), never `/a/client-portal/…`.

### Add an inbound email provider

1. Write an `InboundParser` in `src/email/inbound.ts` that turns the
   provider's webhook body into an `InboundEmail` (from, to, subject, text,
   html, message id, in reply to). Return null for bodies that aren't mail.
2. Add it to `INBOUND_PARSERS` under the name used in `?provider=`.
3. Test it in `tests/email.test.ts` with a real sample payload.
4. Document the webhook URL
   `/api/mod/client-portal/email/inbound?provider=<name>` in `docs/EMAIL.md`
   and the admin's Reply by email section.

The route checks `MOD_CLIENT_PORTAL_INBOUND_SECRET`, then calls
`mod_client_portal_apply_inbound_email`, which verifies the HMAC in the
`+c.<id>.<sig>` / `+t.<id>.<sig>` address. Don't skip the signature check
for a new provider.

### Write a sync adapter

A separate module (`client-portal-adapter-<tool>`), not code in this one.
`docs/SYNC.md` "Writing an adapter" has the layout:

1. `requires: ["client-portal"]`; its migration calls
   `mod_client_portal_register_provider(slug, name, description,
array['case','case_comment'], icon, settings_path)` and its `drop.sql`
   calls `mod_client_portal_unregister_provider(slug)`.
2. Export a `SyncProvider` (`src/sync/types.ts`): `slug`, `push` (a
   `WorkItem` or a comment plus its parent link; return `{ externalId,
externalUrl, version }` or null) and optionally `pull(cursor)`.
3. Its server routes call the hub in `@acme/mod-client-portal/server`:
   `pushPending(provider, siteUrl)` on a schedule,
   `applyExternalChanges(connectionId, changes)` from a verified webhook,
   `pullChanges(provider, siteUrl)` for polling tools, and
   `saveConnectionSecret` / `connectionSecret` for OAuth tokens.
4. Register its schedule with `kit_register_app_schedule` in its
   migration. Nothing in the portal pushes on its own.
5. Copy `tests/sync.test.ts` (the engine against a fake provider).

Until the claim bug is fixed (SKILL.md Known gaps), one connection per
provider is the safe setup.

### Move the widget to kit 2.13 `dashboard.member`

The plan: a 1x1 "Open tickets" and a 2x1 "Waiting on you".

1. In `module.config.ts`, remove `widgets` and add `dashboard.member` with
   two entries: id `open-tickets`, size `1x1`; id `waiting`, size `2x1`. A
   manifest can't have both fields.
2. Write the components in `src/web/widget.tsx` and `src/native/widget.tsx`
   with `DashboardWidgetCard` and `ModWidgetProps` (`size`, `editing`,
   `workspaceId`). Render nothing for staff and non-clients, as today.
3. Count from the RPC's `total`, not `rows.length` of the first 100.
4. The old widget's id is `main` (from `widgets`). Saved layouts that hold
   `client-portal:main` will drop it. Either keep an entry with id `main`
   or accept that people add the new ones themselves. Never rename an id
   once shipped.

### Add a staff action on a ticket

1. A definer function in a new migration: staff check plus a CRM role check
   (`mod_crm_can(scope, 'case', 'write', owner_id)`), so it doesn't repeat
   the gap in 014 (Known gaps).
2. A mutation in `src/hooks/use-portal.ts` that invalidates both
   `portalKeys.case(id)` and the cases lists, through `vk(...)`.
3. A button in `src/web/views/ticket.tsx`, shown only when
   `isStaff && !view`.

### Add a page

1. A view in `src/web/views/` (client) or `src/web/staff/` (staff tool
   wrapped in `StaffShell`), exported from `src/web/pages.tsx`.
2. Route in `module.config.ts` `routes.web`. With `routes.base: ""` a route
   `"thing"` serves `/a/thing`, so pick a name no other module uses. Staff
   tools go under `portal/<tool>`.
3. Wrap client pages in `PortalShell` with a `staff` variant, so staff,
   previews and non-clients get the right screen.
4. Menu entry in `nav.web` (hrefs are full paths, `/a/thing`). Native:
   `routes.native` and `src/native/screens.tsx`.
5. If it replaces an old path, add the old path to `routes.moved`.

## Traps

- **Definer functions read everything.** A missing caller check leaks
  every client's data. The definer-guard test catches new functions, not a
  weakened check in an existing one.
- **The internal flags come in pairs.** CRM writes on a client's behalf set
  `mod_client_portal.internal` to `'on'`, then
  `prev := mod_client_portal_crm_internal(true)`, write, then restore
  `mod_crm.internal` to `prev` and clear the portal flag. Leaving either on
  lets later statements in the same transaction write the CRM as the system.
- **Staff checks skip CRM roles.** `mod_client_portal_is_staff()` checks
  `profiles.is_staff` only. The 014 staff ticket functions are definer, so
  CRM role and private-sharing rules don't apply there.
- **`is_staff()` is false while previewing.** During kit member preview and
  in the staff client view, staff are treated as the client and writes
  raise. Test staff paths with All workspaces picked.
- **Forward the client view header.** Server routes must build the client
  with `portalDb(ctx.supabase, req)`. Without `req`, the
  `x-client-portal-view` header is lost and the call runs as full staff
  (the file upload route has this bug).
- **Query keys include the view.** Build keys with `vk(...)` from
  `useViewKey()`, or a staff member switching workspace sees cached data
  from the other view.
- **Old paths in old migrations.** See "Change a client-facing function".
  A body copied from 002, 003 or 011 brings back `/a/client-portal/` links.
- **Message author comes from triggers.** `mod_client_portal_message_stamp`
  sets `author_id`, `author_kind`, `channel` and `created_at`, and clears
  `is_internal` for clients; `_thread_stamp` sets `created_by`, scope and
  account. Values sent from the client are overwritten, except when the
  portal's internal flag is on (inbound email, system writes).
- **Quotes freeze once sent.** Only drafts can be edited. Accept and decline
  go through `mod_client_portal_respond_quote`, which checks the quote is
  `sent` and not past `valid_until` (it marks it expired). To change a sent quote, make a new one.
- **CRM comment limit.** `mod_crm_case_comments.comment_body` allows 4,000
  characters. Anything that writes comments must cap there (staff reply
  allows 32,000 and fails with a raw constraint error).
- **Attachment visibility is copied at upload.** `is_internal`, contact and
  account are stamped by `mod_client_portal_authorize_upload` and RLS reads
  only those. Changing the owner later (publishing or unpublishing a
  comment) doesn't change who sees the file.
- **`routes.moved` and nav.** Moved paths redirect, but nav hrefs and links
  in code must use the new ones. Removing a `routes.moved` key breaks links
  in emails already sent.
- **Housekeeping registers itself.** 007 calls `kit_register_housekeeping`;
  the kit's hourly `kit-housekeeping` job runs it. Don't also schedule
  `POST /cron/housekeeping` (the README says to; it's outdated). New
  cleanup goes in `mod_client_portal_kit_housekeeping`.
- **Inbound email shares the rate limit.** `POST /email/inbound` sits
  behind the module dispatcher's limit. A busy mailbox can hit it; the
  provider retries.
- **Forms off is enforced only in SQL.** No page or menu reads
  `forms_enabled`, and `/forms/submit` stores the Payload submission before
  the RPC refuses. Check the setting in the route and the forms page first
  if you touch it.
- **Workspace tenancy.** Cases get the workspace's account from the
  `case_workspace_account` trigger. Anything else you file in the CRM
  (opportunities, activities) must use `mod_client_portal_active_account()`
  itself.
