# Chat channels — adding a connector

The chat module exposes a channel framework so the AI bot brain (universal
prompt + channel sub-prompts + skill routing) can answer on any chat platform,
not just the in-app `/a/chat`. Each platform is its own module:
`mod-chat-adapter-<channel>` (see `modules/chat-adapter-slack` and
`modules/chat-adapter-sendblue` for the two shipped examples).

## The contract

`@acme/mod-chat/server` exports `handleChannelMessage(params, messageHandle?)`.
It dedupes (by `messageHandle`), upserts contact/thread state, applies STOP/HELP
compliance + a daily quota, composes the channel-aware system prompt, generates
a buffered reply, and persists the turn + skill stickiness. Channel state lives
in service-path tables (`mod_chat_channel_*`) read via the service-role client —
webhooks have no user session.

## Recipe for a new channel (chat-sdk.dev/adapters)

1. `pnpm mod create chat-adapter-<channel>` and trim to a server-only module
   (no web/native routes; `server.publicRoutes: true`; `requires: ["chat"]`).
2. Add the platform's `@chat-adapter/*` package (or implement the webhook
   verify/normalize/send by hand, as the Slack + Sendblue adapters do).
3. In `src/server/index.ts`, expose `publicRoutes["POST /webhook"]`: verify the
   signature, normalize inbound to `{ text, threadKey, contactKey }`, then call
   `handleChannelMessage({ channel: "<slug>", … })` and send `replyText` back.
4. Pass `isGroup: false` only for a 1:1 conversation (with the Chat SDK,
   `isGroup: thread.isDM !== true`). Left out, the thread counts as a group,
   and group threads never get the tools other modules give AI Chat.
5. Use a `CHAT_CHANNELS` slug from `@acme/config` for `channel` — that slug then
   automatically picks up channel-scoped Universal sub-prompts and skill
   routing. Add new slugs to `CHAT_CHANNELS` as you add channels.
6. Add optional env vars (zod schema + `.env.example` + `turbo.json`) and a
   settings toggle, then `pnpm mod sync` + `pnpm mod payload-migrate <slug>`.

## Linked contacts, codes and tools

A channel contact (a phone number, a Slack user) is linked to an app
account one way:

- **Verified:** the signed-in person asks for a code
  (`POST /api/mod/chat/channels/link/code` with `{ channel, contactKey }`)
  and sends that 6-digit code as a message from the contact within 10
  minutes. `handleChannelMessage` sees it, links the contact and sets
  `verified_at`; the code never reaches the model or the stored thread.
  The person sends the code to the bot rather than the bot sending one to
  the contact, so adapters need no outbound "send" hook and the site can't
  be used to message a number nobody proved they own.
- **Not any more: unverified.** Before 1.8.4, the old link route
  (`POST /api/mod/chat/channels/link`) linked any contact to the caller
  without proof and moved its past threads into the caller's history. It
  now answers 410. Migration 011 gave the threads such links had moved
  back to their contacts; the person verifies to see them again.

Only a verified contact in a 1:1 thread gets the tools other modules give
AI Chat (`chatTools`, docs/MODULES.md). Reads run at once. A `write` call
is held, and the reply ends with "Reply 123456 to confirm: …"; replying
with that code (10 minutes, once) runs it and answers with the result,
without the model. `destructive` tools are never offered over a channel:
the model points the person to the web chat.

An unlinked or unverified contact in a 1:1 thread gets no tools. When an
installed, switched-on module gives AI Chat tools, chat adds one line
under the reply telling them how to link the chat ("To use your account
in this chat, link it: sign in at …, get a link code for this chat, and
send the code here within 10 minutes."). It goes out at most once per
thread per day (UTC), counted in `mod_chat_outbound_counters` under
`verify-hint:<thread id>`, and never in a group thread.

A message that is only a 6-digit code (a mention of the bot in front of it
is ignored) never reaches the model, whether it matches or not. One that
matches nothing (mistyped, expired, already used, or a confirmation sent
in a group thread) is answered "That code didn't match or has expired."
and leaves nothing in the thread. Wrong codes are counted per contact per
day (UTC), in `mod_chat_outbound_counters` under
`wrong-code:<channel>:<contact>`: the fifth, and every wrong one after it
that day, also cancels the link and confirmation codes that contact still
has waiting, so a code can't be found by guessing. The person then asks
for a new one.
