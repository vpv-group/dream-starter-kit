# Reminders: extending it

## Recipes

### Add a column

Title and body (007) are the worked example.

1. New migration `supabase/migrations/008_<what>.sql` (never edit a shipped
   one): `alter table public.mod_reminders add column if not exists …;`
   Keep it nullable so the previous release's code still inserts. If members
   may edit it, allow it in `mod_reminders_guard_update` (a new migration
   with `create or replace function`).
2. Add the field to `createReminderSchema` and the insert in
   `useCreateReminder`.
3. Add an input to `src/web/reminders-page.tsx` and
   `src/native/reminders-screen.tsx`, and show it in the lists and widgets.
4. Use it in `processDueReminders`. `mod_reminders_claim` returns only what
   routing needs; the processor reads text columns with one extra select (a
   changed return type can't use `create or replace`).
5. `pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs reminders`.

### Add a page

1. Component in `src/web/` (and `src/native/`), exported from the entry.
2. Route in `module.config.ts` `routes.web` / `routes.native`; menu entry in `nav` if it needs one.
3. `pnpm mod sync && pnpm mod docs reminders`.

### Change when the job runs

New migration:
`select public.kit_register_app_schedule('mod-reminders-process', '*/5 * * * *', '/api/mod/reminders/cron/process');`
It replaces the job with the same name. Reminders fire up to one interval
late.

### Deliver by email

The `email` channel isn't offered: the kit's mailer is host code and modules
can't import it. When the notifications module ships email delivery, add
`"email"` back to `REMINDER_CHANNELS`, pass `["in_app", "email"]` in
`processDueReminders` and add a `payload.email` rendering (`subject`,
`text`).

### Change retention or the retry cap

`RETENTION_DAYS` and `MAX_ATTEMPTS` in `src/server/index.ts`. `MAX_ATTEMPTS`
must match the `5` in `mod_reminders_claim`; change both (new claim
migration).

## Traps

- `mod_reminders_claim` must stay `security definer` with its role check.
  Module SQL can't `REVOKE`, so the check is the only thing stopping a client
  from claiming everyone's reminders.
- Keep the dedupe key `reminder:<id>`. A row re-claimed after a crash must
  not notify twice; the repeat `notify()` returns `null` and the row is then
  marked sent.
- `processDueReminders` must mark only the rows it delivered. Failed rows stay
  `processing` so the stale-claim path retries them.
- The cron route is in `publicRoutes`. Keep the `isCronRequest` check first;
  without it anyone could trigger delivery.
- Any new table `notify()` writes on your behalf goes in `database.dml`.
- Every mutation must invalidate `["reminders"]`; the widget reads the same
  query.
- `drop.sql` must unregister the schedule and the category, or a removed
  module leaves a cron job calling a 404.
