# Notifications: extending it

The producer contract lives in [`README.md`](../../../../README.md). The
recipes below say where things go; the README has the full field list and
examples.

## Recipes

### Add a column

1. New migration `supabase/migrations/NNN_<what>.sql` (never edit a shipped one).
   Use `add column if not exists`, nullable or with a default: older producers
   keep inserting without it.
2. Map it in `src/server/row.ts` (`NotifyInput`, `toNotificationRow`) and add a
   parameter to `mod_notifications_emit` (new migration, `create or replace`
   with the new argument last and a default). Update `supabase/drop.sql` to
   drop the new signature.
3. `pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs notifications`.

### Add a page

1. Component in `src/web/` (and `src/native/`), exported from the entry.
2. Route in `module.config.ts` `routes.web` / `routes.native`; menu entry in `nav` if it needs one.
3. `pnpm mod sync && pnpm mod docs notifications`.

### Register a category (in a producer module)

This is step 2 of the producer contract.

1. In the producer's manifest: `requires: ["notifications"]`.
2. In a producer migration:
   `select public.mod_notifications_register_category('<slug>.<thing>', '<slug>', 'Label', 'Description.', 'everyone', '{in_app,push}', false);`
   The key must match `^[a-z][a-z0-9-]*(\.[a-z0-9_-]+)+$`. It's an upsert, so
   a later migration can change the label.
3. In the producer's `drop.sql`:
   `select public.mod_notifications_unregister_module('<slug>');`
4. Optional, for TypeScript producers: declare the same keys with
   `defineNotificationCategories({...})` so `notify()` calls use a typed key.
5. `pnpm mod docs <producer>` lists the category under "Notification
   categories registered". `modules/reminders/supabase/migrations/006_notification_category.sql`
   is the smallest example.

### Emit from TypeScript

Use this from server routes, cron routes and services.

```ts
import { notify } from "@acme/mod-notifications/server";

await notify(db, {
  userId,
  category: "<slug>.<thing>",
  title: "…",
  body: "…",
  url: "/a/<slug>/…",
  dedupeKey: `<thing>:${id}:${userId}`,
});
```

- `db` is the service-role client to notify another user, or the caller's
  RLS client to notify themself.
- Add `"@acme/mod-notifications": "workspace:*"` to the producer's
  `package.json`, and list `mod_notifications` and
  `mod_notifications_push_tokens` in the producer's `database.dml` (reminders
  does).
- The category must be registered (`notify()` throws for an unknown key
  before saving anything). Without `channels`, the category's
  `default_channels` decide: Expo push goes out only when they include `push`
  (and `push: false` always skips it). A failed push is logged, never thrown:
  the in-app row is already saved. Returns the id, or `null` for a repeat
  `dedupeKey`.

### Emit from SQL

Use this from row triggers, definer functions and edge functions.

```sql
perform public.mod_notifications_emit(
  _user => …, _category => '<slug>.<thing>',
  _title => …, _url => '/a/<slug>/' || new.id,
  _dedupe_key => '<thing>:' || new.id);
```

- A trigger, the service role, or a session with no JWT may notify anyone.
- A definer function called by a client must run
  `perform set_config('mod_notifications.emit', 'on', true);` first, and must
  pick the recipient itself. Never let the client pass an arbitrary user id.
- No push is sent from SQL today. If the user must get a push, emit from
  TypeScript instead.

### Add a delivery channel

Email, web push and SMS are already accepted by the contract and stored, so a
new channel is delivery code here, not a producer change.

1. Decide where delivery runs. `notify()` is synchronous and only covers
   TypeScript producers. To cover SQL producers too, add a worker that reads
   new rows: a schedule (`kit_register_app_schedule` plus a `publicRoutes`
   cron route checking `isCronRequest`) or a Supabase Queue fed by a trigger
   on `mod_notifications`.
2. Choose the channels for a row: `channels` if set, else the category's
   `default_channels` (today nothing reads `default_channels`).
3. Render from `payload.<channel>` (`EmailPayload`, `PushPayload` in
   `src/contract.ts`), falling back to `title` / `body`. Resolve app-path
   `action.url` values against the site URL.
4. Track delivery so a retry never sends twice: a new
   `mod_notifications_deliveries` table (`notification_id`, `channel`,
   `status`, `attempts`) with RLS on and no client policies.
5. Secrets go in a `./env` entry (`MOD_NOTIFICATIONS_*`) and `.env.example`,
   never in settings.
6. Update the channel table in `README.md` and in this skill's SKILL.md.

### Show a "Mark all read" button

`useMarkAllNotificationsRead()` exists in `src/hooks/use-notifications.ts`.
Add a button to `src/web/notifications-page.tsx` and the bell header; on
native, to `src/native/notifications-screen.tsx`.

## Traps

- Every mutation must invalidate `["notifications"]`. The unread count lives
  under `["notifications", "unread-count"]`, so the prefix covers both.
- `mod_notifications_emit` and `broadcast` must stay `security definer` with
  `set search_path = ''`. Their caller checks are the only guard: module SQL
  can't `GRANT` or `REVOKE`.
- In the caller checks, wrap the whole condition in `coalesce(…, false)`.
  `auth.uid()` is null for anon, and a null must refuse.
- Changing `emit`'s argument list creates a new overload. Drop the old
  signature in the same migration and in `drop.sql`.
- Old mobile builds still upsert tokens with `onConflict: "user_id,token"`.
  Keep the `(user_id, token)` unique key and the claim trigger (migration 006).
- `src/web` must stay client-safe; the client registry imports the widget
  from it. `notify()` stays in `./server` behind `import "server-only"`.
- `src/native/push.ts` runs side effects on import (notification handler,
  tap listener, sign-out hook). Keep imports of it in native code only.
- Removing this module doesn't remove the header bell's gated block in
  `apps/nextjs/src/components/site-header.tsx`; delete it by hand.
