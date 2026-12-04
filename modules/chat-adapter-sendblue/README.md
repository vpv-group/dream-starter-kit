# @acme/mod-chat-adapter-sendblue

The Sendblue connector: answers over iMessage/SMS with the AI Chat bot brain (`@acme/mod-chat`). A
secret-verified webhook normalizes inbound messages (transcribing voice memos
via the chat module's Whisper integration when `OPENAI_API_KEY` is set),
runs them through `handleChannelMessage()` (which applies STOP/HELP compliance

- a daily outbound quota), and replies via the Sendblue send API.

## Setup

1. In your Sendblue dashboard, point the inbound webhook at
   `https://<your-host>/api/mod/chat-adapter-sendblue/webhook`.
2. Set env: `SENDBLUE_API_KEY`, `SENDBLUE_API_SECRET`, `SENDBLUE_FROM_NUMBER`
   (E.164), and optionally `SENDBLUE_WEBHOOK_SECRET` (recommended — sent as the
   `sb-signing-secret` header) and `SENDBLUE_STATUS_CALLBACK_URL`.
3. Toggle the adapter + set the daily outbound quota on the **Sendblue** tab of
   **AI Chat → Settings** in `/admin`; quota changes apply on the next message.

## Compliance + quotas

STOP/UNSUBSCRIBE opts a contact out and only START opts them back in (HELP is
answered either way); the daily per-from-number outbound quota is claimed
atomically in `handleChannelMessage`. Voice memos are transcribed with AI Chat's
Transcription Model before hitting the model; Sendblue's `message_handle`
dedupes retries. The chat paywall applies too: a
contact linked to an account is held to that account's plan, an unlinked one
counts as a signed-out visitor.

## Channel sub-prompts

Add a channel sub-prompt for `sms-sendblue` on **AI Chat → Settings → System
Prompts** to keep texts short and link-light.

To use the official `chat-adapter-sendblue` package instead of the manual
parser, hand the raw `Request` to `chat.webhooks.sendblue(req)` in
`src/server/index.ts` — the normalize → `handleChannelMessage` → reply shape is
identical.
