# Sendblue Adapter: data model

The adapter has no tables. Its only stored data is its settings row in the
`cms` schema (`ext_chat_adapter_sendblue_settings`, Payload). Each text is
written into AI Chat's tables by `handleChannelMessage`
(`modules/chat/src/server/channel.ts`), with the service-role client.

```
 Sendblue webhook (inbound, status RECEIVED)
            │  sb-signing-secret checked (SENDBLUE_WEBHOOK_SECRET)
            ▼
 respond(thread, message)                 src/server/index.ts
            │  no text + audio + OPENAI_API_KEY → transcribeAudio()
            │  channel    = "sms-sendblue"
            │  threadKey  = thread.id  "sendblue:<from>:<contact>"
            │                          or "sendblue:<from>:g:<group_id>"
            │  contactKey = sender's phone number (E.164)
            │  quotaKey   = SENDBLUE_FROM_NUMBER, dailyQuota from settings
            ▼
 handleChannelMessage()                   @acme/mod-chat/server
            │
            ├─► mod_chat_channel_contacts   upsert; STOP sets opted_out,
            │                               START/HELP clears it
            ├─► mod_chat_outbound_counters  read: stop at the daily quota
            ├─► mod_chat_threads            one row per (sms-sendblue,
            │                               threadKey); user_id if linked
            ├─► mod_chat_messages           user turn, then assistant turn
            ├─► mod_chat_threads            skill stickiness, updated_at
            └─► mod_chat_outbound_counters  +1 for (from-number, UTC day)
            │
            ▼
 thread.post(replyText)                   Sendblue send API
```

STOP and HELP replies are sent but not saved as messages, and they don't
count against the quota. `mod_chat_processed_inbound` is not used (no
`messageHandle` is passed).

A member sees their text threads in `/a/chat` once their phone number is
linked to their account (`POST /api/mod/chat/channels/link` with
`channel: "sms-sendblue"`, `contactKey: "+1…"`). Nothing in this module
calls it. To verify the number (needed for the tools other modules give AI
Chat), the person asks `POST /api/mod/chat/channels/link/code` for a code
and texts it to the site's number. Group iMessages are passed as
`isGroup: true` (chat-adapter-sendblue 1.0.2) and never get tools.

## Who can see what

| Table                        | Read                              | Write  | Policy / function           |
| ---------------------------- | --------------------------------- | ------ | --------------------------- |
| `mod_chat_threads` (chat)    | the linked member; else nobody    | server | chat's `"… own"` RLS        |
| `mod_chat_messages` (chat)   | the linked member, via the thread | server | chat's `"… via own thread"` |
| `mod_chat_channel_contacts`  | server only                       | server | no policies                 |
| `mod_chat_outbound_counters` | server only                       | server | no policies                 |
| Settings (`cms`)             | staff                             | staff  | Payload module settings     |

## Key SQL functions

None.

## Scheduled jobs and housekeeping

None. Counter rows (one per from-number per day) are never purged.
