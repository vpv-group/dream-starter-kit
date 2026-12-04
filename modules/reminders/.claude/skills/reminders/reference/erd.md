# Reminders: data model

One table, owned by a profile. Delivery writes into the notifications
module's tables through `notify()`, matched by a dedupe key, not a foreign
key.

```
┌──────────────┐ user_id  ┌──────────────────────────┐
│ profiles     │◄─────────┤ mod_reminders            │
│ (core)       │ (cascade)│ id, user_id, due_at      │
└──────────────┘          │ channel: push | email    │
       ▲                  │ title, body (optional)   │
       │                  │ status: pending |        │
       │                  │   processing | sent |    │
       │                  │   canceled | failed      │
       │                  │ attempts, claimed_at     │
       │                  └────────────┬─────────────┘
       │ user_id                       │ notify(): dedupe_key =
       │                               │ 'reminder:' || id (no FK)
       │                  ┌────────────▼─────────────┐
       └──────────────────┤ mod_notifications        │
                          │ (notifications module)   │
                          │ category 'reminders.due' │
                          └──────────────────────────┘
```

Status flow:

```
pending ──claim──► processing ──notify ok──► sent
                       │
                       └─ crash or notify error: stays processing;
                          re-claimed after 10 min, up to 5 attempts, then
                          failed (marked by the processor, or by the claim
                          for a crash on the last attempt)
pending ──member──► canceled
```

Indexes: partial `(due_at) where status = 'pending'` for the due scan,
partial `(claimed_at) where status = 'processing'` for stuck claims,
`(user_id)` for the owner's list.

## Who can see what

| Table           | Read  | Write                                                                                                       | Policy / function                                                                                                      |
| --------------- | ----- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `mod_reminders` | owner | owner: insert (pending only), update (own pending: `due_at`, `channel`, `title`, `body`, or cancel), delete | per-command `"mod_reminders: … own"` policies + `mod_reminders_guard_update` trigger; the cron route uses service role |

Anonymous Supabase users have the `authenticated` role, so they can create
reminders for themselves; there is no restrictive anon policy.

## Key SQL functions

| Function              | Called by                          | What it does                                                                                                                                                                                                                                                                       | Caller check                       |
| --------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `mod_reminders_claim` | `processDueReminders` (cron route) | Picks up to `_limit` (1–1000, default 100) due pending rows plus stale `processing` rows (`claimed_at` older than `_stale_after`, attempts < 5), `for update skip locked`; marks them `processing`, bumps `attempts`. First marks stale `processing` rows with 5 attempts `failed` | Refuses `authenticated` and `anon` |

## Scheduled jobs and housekeeping

- `mod-reminders-process`, `* * * * *`, registered by `004_schedule.sql` with
  `kit_register_app_schedule`. It calls `/api/mod/reminders/cron/process`
  with the cron bearer secret.
- `005_retire_legacy_schedule.sql` removes the pre-1.2 `reminders-process`
  job that called an edge function.
- `drop.sql` unregisters the schedule and the category.
- Housekeeping: the cron route deletes sent, canceled and failed reminders
  older than 90 days (`purgeFinishedReminders`).
