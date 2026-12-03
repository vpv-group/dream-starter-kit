# Reminders: extending it

## Recipes

### Add a column

The most common request is a title or message, so the reminder says more than
"You have a reminder due."

1. New migration `supabase/migrations/007_<what>.sql` (never edit a shipped
   one): `alter table public.mod_reminders add column if not exists title text;`
   Keep it nullable so the previous release's code still inserts.
2. Add the field to `createReminderSchema` (`src/validators/reminder.ts`) and
   to the insert in `useCreateReminder` (`src/hooks/use-reminders.ts`).
3. Add an input to `src/web/reminders-page.tsx` and
   `src/native/reminders-screen.tsx`, and show it in the lists and widgets.
4. Return the column from `mod_reminders_claim`: a new migration that drops
   and recreates the function with the extra column in `returns table (…)`.
   A changed return type can't use `create or replace` alone.
5. Use it in `processDueReminders` (`title: reminder.title ?? "Reminder"`).
6. `pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs reminders`.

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

The `email` channel is stored but sends in-app only. When the notifications
module ships email delivery, change the `channels` line in
`processDueReminders` to pass `["in_app", "email"]` and add a
`payload.email` rendering (`subject`, `text`). Until then there is nothing to
wire.

### Add a "failed" status

1. New migration: replace `mod_reminders_status_check` to allow `failed`.
2. A new claim migration (or a housekeeping function) that sets `failed` on
   `processing` rows with `attempts >= 5`.
3. Show it in the page and screen.

### Clean up old reminders

Register retention for sent rows with `kit_register_retention` and a purge
function with `kit_register_housekeeping` (delete in batches of at most
10k). Unregister both in `drop.sql`.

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
