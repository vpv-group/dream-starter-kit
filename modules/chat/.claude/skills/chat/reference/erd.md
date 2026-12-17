# AI Chat: data model

Solid arrows are foreign keys; dotted lines are links by value that no
foreign key enforces. Columns are listed in facts.generated.md.

```
┌─────────────────────────┐            ┌──────────────────┐
│ mod_chat_paywall_events │  user_id   │ profiles (core)  │
│ id, kind, detail        ├───────────►│ id               │◄────────────┐
└─────────────────────────┘  cascade   └──────────────────┘             │
┌─────────────────────────┐  user_id     ▲            ▲                 │
│ mod_chat_channel_       │  set null    │            │ user_id         │
│ contacts                ├──────────────┘            │ cascade,        │
│ PK channel, contact_key │                           │ nullable        │
│ user_id?, opted_out     │                           │                 │
└────────────┬────────────┘                           │                 │
             ┊ same channel + contact_key (no FK)     │                 │
┌────────────┴────────────┐                           │                 │
│ mod_chat_threads        ├───────────────────────────┘                 │
│ id, user_id?, title     │                                             │
│ channel, contact_key    │                       ┌──────────────────┐  │
│ channel_thread_key      ├┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄►│ mod-chat-skills  │  │
│ active_skill_slug       │  active_skill_slug    │ (Payload, cms)   │  │
│ visibility              │  = slug, no FK        │ slug, triggers[] │  │
└─────────────────────────┘                       └──────────────────┘  │
      ▲ thread_id     ▲ thread_id                                       │
      │ cascade       │ cascade                             user_id     │
┌─────┴───────────┐ ┌─┴───────────────┐   ┌─────────────────────────┐   │
│ mod_chat_       │ │ mod_chat_votes  │   │ mod_chat_documents      ├───┤
│ messages        │◄┤ PK thread_id,   │   │ PK id, created_at       │   │
│ id, role,       │ │    message_id   │   │ title, content, kind    │   │
│ content, parts, │ │ is_upvoted      │   └────────────▲────────────┘   │
│ attachments,    │ └─────────────────┘                │ (document_id,  │
│ token_usage     │  message_id, cascade               │ document_      │
└─────────────────┘                                    │ created_at)    │
                                                       │ cascade        │
                                          ┌────────────┴────────────┐   │
                                          │ mod_chat_suggestions    ├───┘
                                          │ id, original_text,      │
                                          │ suggested_text          │
                                          └─────────────────────────┘

Server-only (RLS on, no permissive policies): `mod_chat_channel_codes`
(channel, contact_key, user_id → profiles, code_salt, code_hash,
expires_at, used_at) and `mod_chat_pending_tool_calls` (thread_id →
threads, channel, contact_key, user_id → profiles, provider, tool_name,
input, summary, code_salt, code_hash, expires_at, used_at), plus these,
which have no foreign keys:
┌───────────────────────┐ ┌──────────────────────┐ ┌────────────────────────┐
│ mod_chat_processed_   │ │ mod_chat_outbound_   │ │ mod_chat_content_      │
│ inbound               │ │ counters             │ │ chunks                 │
│ PK message_handle     │ │ PK sender, day       │ │ collection, doc_id     │
│ channel, received_at  │ │ count                │ │ (a CMS doc, no FK)     │
└───────────────────────┘ └──────────────────────┘ │ access_level, url      │
                                                   │ embedding vector(1536) │
                                                   └────────────────────────┘
```

Notes:

- `mod_chat_threads.user_id` is null for a channel thread whose contact is not
  linked to an account yet. RLS (`user_id = auth.uid()`) hides those rows from
  every member. A verified link (`linkChannelContact` with `verifiedBy`)
  sets `user_id` on the contact and its threads; only then do the threads
  show in that member's history.
- A contact is **verified** (`verified_at`, `verified_by = 'code'`) once the
  person sent, from that channel identity, a link code the web showed them
  (`mod_chat_channel_codes`, migration 010). Only a verified contact in a
  1:1 thread gets provided tools. An unverified link counts for nothing:
  threads stay unowned and the contact is answered as signed out. The old
  `POST /channels/link` answers 410 (1.8.4); migration 011 put back the
  threads unverified links had moved.
- `mod_chat_channel_codes` (link codes) and `mod_chat_pending_tool_calls`
  (write tool calls held for a reply code) keep a salted sha256 of each
  6-digit code (`code_salt`, `code_hash`), expire after 10 minutes and are
  used once (`used_at`). Both reference `profiles` (cascade); held calls
  also reference their thread (cascade). Purged a week after they expire.
  Too many wrong codes from a contact in a day set `used_at` on all its
  waiting rows in both tables (`recordWrongCode`); the count is a
  `mod_chat_outbound_counters` row with sender
  `wrong-code:<channel>:<contact>`.
- `(channel, channel_thread_key)` is unique where the key is set: one thread
  per Slack thread or SMS conversation.
- `contact_key` on a thread matches `mod_chat_channel_contacts.contact_key`
  for the same `channel` (no foreign key).
- `active_skill_slug` names a `mod-chat-skills` document in the CMS (no
  foreign key; a deleted skill is ignored).
- Documents are versioned: every save inserts a row with a new `created_at`
  under the same `id`.
- `mod_chat_channel_threads` (migration 004) was dropped in 005. It stays in
  `database.tables` only so the old DDL passes the ownership lint.
- Image uploads go to the `chat-uploads` Storage bucket (host migration),
  path `<user_id>/<uuid>-<name>`; messages keep a 24 h signed URL.

## Who can see what

| Table                         | Read                | Write               | Policy / function                                                                 |
| ----------------------------- | ------------------- | ------------------- | --------------------------------------------------------------------------------- |
| `mod_chat_threads`            | owner               | owner               | `"mod_chat_threads: own"` + `"… no anon"` (restrictive, host migration)           |
| `mod_chat_messages`           | owner of the thread | owner of the thread | `"mod_chat_messages: via own thread"` + `"… no anon"` (host)                      |
| `mod_chat_votes`              | owner of the thread | owner of the thread | `"mod_chat_votes: via own thread"` + `"… no anon"` (host)                         |
| `mod_chat_documents`          | owner               | owner               | `"mod_chat_documents: own"` + `"… no anon"` (host)                                |
| `mod_chat_suggestions`        | owner               | owner               | `"mod_chat_suggestions: own"` + `"… no anon"` (host)                              |
| `mod_chat_paywall_events`     | owner               | owner (insert only) | `"insert own"`, `"read own"`, `"no anon"` (008); staff totals via service role    |
| `mod_chat_channel_contacts`   | server              | server              | no policies; `handleChannelMessage`, `linkChannelContact`, Home stat              |
| `mod_chat_processed_inbound`  | server              | server              | no policies; dedupe in `handleChannelMessage` (only when given a `messageHandle`) |
| `mod_chat_outbound_counters`  | server              | server              | no policies; daily quota and wrong-code count (`mod_chat_claim_outbound`)         |
| `mod_chat_content_chunks`     | server              | server              | no policies; indexer and `retrieveKnowledge` with the service role                |
| `mod_chat_channel_codes`      | server              | server              | restrictive `"no anon"` only (010), so deny-all; `POST /channels/link/code`       |
| `mod_chat_pending_tool_calls` | server              | server              | restrictive `"no anon"` only (010), so deny-all; held writes in channel chats     |
| `mod-chat-skills` (Payload)   | staff               | staff               | Payload `isStaff`; the router reads enabled skills through the Local API          |

The host's no-anon policies come from
`supabase/migrations/20260624000000_anon_identity.sql` (threads, messages) and
`20260702000000_anon_block_cost_tables.sql` (documents, suggestions, votes),
renamed to `mod_*` by 006. They are skipped when the table did not exist yet.

## Key SQL functions

| Function                 | Called by                                    | What it does                                                                     | Caller check                                                        |
| ------------------------ | -------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `mod_chat_match_content` | `retrieveKnowledge` (`src/server/knowledge`) | Cosine search over `mod_chat_content_chunks`, filtered by `min_similarity`, ≤ 50 | `security invoker`: callers other than the service role see no rows |

## Scheduled jobs and housekeeping

- `mod-chat-index-content`, `*/5 * * * *`, calls `GET /api/mod/chat/cron/index`
  (registered in 008 with `kit_register_app_schedule`, removed in `drop.sql`).
  Each run embeds up to 25 new or changed published documents from the
  Knowledge tab's collections and deletes passages of documents that are gone,
  unpublished or from collections no longer listed. Skips when Knowledge is
  off or there is no gateway key.
- Staff can run it by hand on the Knowledge tab (`POST /admin/knowledge/reindex`,
  40 documents a call; the panel repeats while some are pending).
- No retention or housekeeping is registered. Threads and messages stay until
  the member deletes them or their profile is deleted (cascade).
  `mod_chat_processed_inbound` and `mod_chat_outbound_counters` grow without a
  purge.
