# Slack Adapter: data model

The adapter has no tables. Its only stored data is its settings row in the
`cms` schema (`ext_chat_adapter_slack_settings`, Payload). Each Slack message
is written into AI Chat's tables by `handleChannelMessage`
(`modules/chat/src/server/channel.ts`), with the service-role client.

```
 Slack event (app_mention / message.im)
            │  verified by @chat-adapter/slack
            ▼
 respond(thread, message)                 src/server/index.ts
            │  channel     = "slack"
            │  threadKey   = thread.id     "slack:<channel>:<thread_ts>"
            │  contactKey  = author.userId "U…" (Slack user id)
            │  displayName = author.fullName
            ▼
 handleChannelMessage()                   @acme/mod-chat/server
            │
            ├─► mod_chat_channel_contacts   upsert (slack, U…); STOP / HELP
            ├─► mod_chat_threads            one row per (slack, threadKey);
            │                               user_id = contact's user, if linked
            ├─► mod_chat_messages           user turn, then assistant turn
            └─► mod_chat_threads            skill stickiness, updated_at
            │
            ▼
 thread.post(replyText)                   chat.postMessage, same thread
```

Slack also uses `mod_chat_outbound_counters` (the daily reply quota, keyed
`slack`) and `mod_chat_processed_inbound` (Slack's message id is the
`messageHandle`, so a redelivered event is dropped).

A Slack thread shows in a member's `/a/chat` history once their Slack user
id is linked to their account (`POST /api/mod/chat/channels/link` with
`channel: "slack"`, `contactKey: "U…"`). Nothing in this module calls it.
To verify the link (needed for the tools other modules give AI Chat), the
person asks `POST /api/mod/chat/channels/link/code` for a code and sends it
to the bot from that Slack user. Only 1:1 DMs are passed as
`isGroup: false` (chat-adapter-slack 1.1.1), so only DMs get tools.

## Who can see what

| Table                       | Read                              | Write  | Policy / function           |
| --------------------------- | --------------------------------- | ------ | --------------------------- |
| `mod_chat_threads` (chat)   | the linked member; else nobody    | server | chat's `"… own"` RLS        |
| `mod_chat_messages` (chat)  | the linked member, via the thread | server | chat's `"… via own thread"` |
| `mod_chat_channel_contacts` | server only                       | server | no policies                 |
| Settings (`cms`)            | staff                             | staff  | Payload module settings     |

## Key SQL functions

None.

## Scheduled jobs and housekeeping

None.
