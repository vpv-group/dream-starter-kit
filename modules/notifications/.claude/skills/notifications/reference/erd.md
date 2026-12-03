# Notifications: data model

Four tables. Two hang off `profiles`; categories and push tickets stand
alone. `mod_notifications.category` names a category key, but there is no
foreign key: an unregistered key is accepted.

```
                    ┌──────────────────────────────┐
                    │ profiles (core)              │
                    │ id, is_anonymous             │
                    └──────────────────────────────┘
                        ▲          ▲            ▲
          user_id       │          │ actor_id   │ user_id
          (cascade)     │          │ (set null) │ (cascade)
  ┌─────────────────────┴──────────┴──┐   ┌─────┴─────────────────────────┐
  │ mod_notifications                 │   │ mod_notifications_push_tokens │
  │ id, user_id, actor_id             │   │ id, user_id, token, platform  │
  │ category, type, source_module     │   │ unique (token)                │
  │ title, body, url, data            │   │ unique (user_id, token)       │
  │ entity_type, entity_id            │   └───────────────────────────────┘
  │ channels[], payload, dedupe_key   │                │ token (by value,
  │ read_at, created_at               │                │ no FK)
  │ unique (user_id, dedupe_key)      │                ▼
  └───────────────────────────────────┘   ┌───────────────────────────────┐
                │ category = key          │ mod_notifications_push_tickets│
                │ (by value, no FK)       │ id (Expo ticket id), token    │
                ▼                         │ created_at                    │
  ┌───────────────────────────────────┐   └───────────────────────────────┘
  │ mod_notifications_categories      │
  │ key (PK), module, label           │
  │ audience, default_channels[]      │
  │ transactional                     │
  └───────────────────────────────────┘
```

Notes:

- `type` is the pre-1.1 name for `category`. Both are written with the same
  value.
- `data.url` copies `url` for readers written before 1.1.
- `channels` may hold `in_app`, `push`, `web_push`, `email`, `sms`
  (`mod_notifications_channels_check`).
- `url` must match `^(/($|[^/\\])|https://)` (`mod_notifications_url_check`).
- Indexes: `(user_id, created_at desc)` for the feed; `(user_id)` on unread
  rows only, for the unread count; `(actor_id)` for profile deletes.

## Who can see what

| Table                            | Read               | Write                                       | Policy / function                                                                  |
| -------------------------------- | ------------------ | ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `mod_notifications`              | owner              | owner (insert, update, delete own rows)     | `"mod_notifications: own"`; others write through `emit`, `broadcast`, service role |
| `mod_notifications_categories`   | any signed-in user | migrations and service role only            | `"…: read"`, `"…: no anon"` (restrictive); `register_category`                     |
| `mod_notifications_push_tokens`  | owner              | owner; register moves a token to the caller | `"mod_notifications_push_tokens: own"`; `register_push_token`, claim trigger       |
| `mod_notifications_push_tickets` | service role only  | service role only                           | RLS on, no policies                                                                |

Anonymous Supabase users have the `authenticated` role, so the `own` policies
apply to them too. `register_push_token` refuses anonymous sessions.

## Key SQL functions

| Function                                  | Called by                                                    | What it does                                                                                      | Caller check                                                             |
| ----------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `mod_notifications_register_category`     | Producer migrations                                          | Upserts a category row                                                                            | Refuses `authenticated` and `anon`                                       |
| `mod_notifications_unregister_module`     | Producer `drop.sql`                                          | Deletes a module's categories; keeps past notifications                                           | Refuses `authenticated` and `anon`                                       |
| `mod_notifications_emit`                  | Producer triggers and definer functions, edge functions      | Inserts one row, returns its id, or null on a repeat dedupe key. No push                          | Trigger, service role / no JWT, `mod_notifications.emit = 'on'`, or self |
| `mod_notifications_audience`              | `broadcast`, the CMS dispatcher                              | Users for `all`, `users` (ids) or `tags`; never anonymous users                                   | Refuses `authenticated` and `anon`                                       |
| `mod_notifications_broadcast`             | CMS dispatcher (`packages/mcp/src/dispatch/run-dispatch.ts`) | Inserts one in-app row per audience member, idempotent per dedupe key; returns the count          | Refuses `authenticated` and `anon`                                       |
| `mod_notifications_audience_tokens`       | CMS dispatcher                                               | Pages the audience's push tokens (keyset on id, ≤1000 per page)                                   | Refuses `authenticated` and `anon`                                       |
| `mod_notifications_register_push_token`   | Native app (`registerForPushNotifications`)                  | Inserts the token for the caller, or moves it from another user                                   | Signed in and not anonymous                                              |
| `mod_notifications_unregister_push_token` | Native app, before sign-out                                  | Deletes the caller's own row for that token                                                       | Signed in                                                                |
| `mod_notifications_push_token_claim`      | Trigger, before insert on push tokens                        | Deletes other users' rows with the same token (keeps old app builds that upsert directly working) | Trigger (definer)                                                        |
| `mod_notifications_unread_count`          | `useUnreadCount`                                             | Counts the caller's unread rows                                                                   | Invoker; RLS plus `user_id = auth.uid()`                                 |
| `mod_notifications_mark_all_read`         | `useMarkAllNotificationsRead`                                | Marks the caller's unread rows read                                                               | Invoker; RLS plus `user_id = auth.uid()`                                 |

## Scheduled jobs and housekeeping

None registered by this module. The kit runs two jobs that touch its tables:

- `dispatch-notifications` (Payload task, every minute via `kit-payload-jobs`):
  sends scheduled CMS notifications with `broadcast` and
  `audience_tokens`, then writes push tickets.
- `push-receipts`: reads Expo receipts about 15 minutes later, deletes tokens
  that return `DeviceNotRegistered`, deletes processed tickets, and deletes
  tickets older than 24 hours.

There is no retention for `mod_notifications`: rows are kept until the user
deletes them or the profile is deleted.
