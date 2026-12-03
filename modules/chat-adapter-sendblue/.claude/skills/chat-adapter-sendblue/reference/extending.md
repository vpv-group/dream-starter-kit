# Sendblue Adapter: extending it

## Recipes

### Set up Sendblue

1. In the Sendblue dashboard, get the API key, API secret and your Sendblue
   number.
2. Set the inbound webhook to
   `https://<your-host>/api/mod/chat-adapter-sendblue/webhook`, and set a
   webhook secret there.
3. Set env (already in `packages/config/src/env.ts` and `.env.example`):
   - `SENDBLUE_API_KEY`, `SENDBLUE_API_SECRET`;
   - `SENDBLUE_FROM_NUMBER` in E.164 (`+15550100`);
   - `SENDBLUE_WEBHOOK_SECRET`, the same secret (always set it);
   - `SENDBLUE_STATUS_CALLBACK_URL` (optional, delivery status);
   - `OPENAI_API_KEY` (optional, voice memos).
4. In /admin, AI Chat → Settings → Sendblue: leave Enabled on and set Daily
   Outbound Quota.
5. Text the number.

Local testing needs a public URL that forwards to `:3000` (a tunnel), set as
the webhook.

### Change the daily quota

Set Daily Outbound Quota on the Sendblue tab (0 = unlimited). It counts
replies per `SENDBLUE_FROM_NUMBER` per UTC day in
`mod_chat_outbound_counters`. When the quota is reached the bot stays
silent. Today a running instance keeps the old value until it restarts
(see Traps); to fix that, read the setting per request and pass it to
`handleChannelMessage` instead of to `createBot`.

### STOP and HELP

Handled for every channel in `handleChannelMessage`
(`modules/chat/src/server/channel.ts`). Only whole messages match, after
trimming and lower-casing:

| Text                                 | Effect                                    | Reply                                                               |
| ------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------- |
| stop, unsubscribe, cancel, end, quit | `opted_out = true`                        | "You're unsubscribed and won't get more messages."                  |
| start (when opted out)               | `opted_out = false`, then a normal answer | the model's answer                                                  |
| help, info                           | `opted_out = false` if set                | "Reply STOP to unsubscribe. Otherwise, just tell me what you need." |
| anything else while opted out        | nothing                                   | none                                                                |

To change the words or replies, edit `STOP_WORDS`, `HELP_WORDS` and the
reply strings there. That changes Slack too. Check your carrier and
messaging rules (for example, whether HELP may opt someone back in) before
you rely on these defaults.

### Give texts their own voice

AI Chat → Settings → System Prompts → Channel Sub-Prompts → add one with
Channels `sms-sendblue` ("Keep replies under 300 characters, no markdown").

### Voice memos

`respond` in `src/server/index.ts` transcribes the first audio attachment
when the message has no text and `OPENAI_API_KEY` is set. To use AI Chat's
Transcription Model setting instead of the hardcoded `"openai/whisper-1"`,
load chat's settings (`getModuleSettings` with chat's `settings`, or a small
export from chat) and pass `transcriptionModel`.

### Pass the message id for dedupe

Pass `message.id` (Sendblue's `message_handle`) as the second argument to
`handleChannelMessage`. Chat then records it in
`mod_chat_processed_inbound` and ignores retries across instances.

### Add a setting

1. Add the field to `src/payload/settings.ts` and to
   `SendblueAdapterSettings`.
2. `pnpm mod payload-migrate chat-adapter-sendblue && pnpm mod docs chat-adapter-sendblue`.
3. Read it in the webhook through `getAdapterSettings`.

## Traps

- **In-memory state.** The bot lives in a module-level variable with
  `createMemoryState()`. It is created once per instance with the quota of
  the first request (`getBot(dailyQuota)`), so quota changes need a restart.
  Dedupe is per instance and lost on a cold start. History is safe in
  chat's tables.
- **Sendblue retries** if the webhook is slow. The handler answers at once
  and does the work in `after()` (`waitUntil`). Don't await the model before
  returning.
- **The quota is per from-number, not per contact.** One busy contact can
  use up the day for everyone. It is also checked before and bumped after
  the reply, so parallel texts can exceed it slightly.
- **Group chats** get their own thread (`sendblue:<from>:g:<group>`), but
  STOP opts out only the sender.
- **Models.** Never hardcode a model id here (golden rule #5). The reply
  model is AI Chat's default model.
- **Links in texts.** Knowledge answers use absolute links built from
  `NEXT_PUBLIC_SITE_URL`; set it in production.
