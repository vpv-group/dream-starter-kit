# Slack Adapter: extending it

## Recipes

### Set up the Slack app

1. Create a Slack app at https://api.slack.com/apps → From a manifest, and
   paste `slack-app-manifest.json`. Replace `YOUR_HOST` in `request_url`
   with your public host. Rename the bot if you like.
2. Install it to the workspace. Copy the Bot User OAuth Token (`xoxb-…`) and
   the Signing Secret (Basic Information).
3. Set `SLACK_BOT_TOKEN` and `SLACK_SIGNING_SECRET` in the deployment's env
   (they are already in `packages/config/src/env.ts` and `.env.example`).
4. Slack checks the Request URL right away. The route must be reachable and
   the env set, or the check fails (503).
5. In /admin, AI Chat → Settings → Slack: leave Enabled on.
6. Mention the bot in a channel it's in, or DM it.

Local testing needs a public URL that forwards to `:3000` (a tunnel), set as
the Request URL.

### Give Slack its own voice

AI Chat → Settings → System Prompts → Channel Sub-Prompts → add one with
Channels `slack` (for example "Keep answers short and use Slack mrkdwn").
No code change.

### Answer more than mentions and DMs

`createBot` in `src/server/index.ts` registers `onNewMention` and
`onDirectMessage`. The Chat SDK has more hooks (for example subscribed
threads). Add the event to the Slack app's `bot_events` too.

### Add a setting

1. Add the field to `src/payload/settings.ts` and to `SlackAdapterSettings`.
2. `pnpm mod payload-migrate chat-adapter-slack && pnpm mod docs chat-adapter-slack`.
3. Read it in the webhook through `getAdapterSettings`.

### Add a daily quota

`handleChannelMessage` already supports one. Pass `quotaKey` (for example
the team id) and `dailyQuota` from a new setting, as the Sendblue adapter
does.

### Link Slack users to accounts

`POST /api/mod/chat/channels/link` with `{ channel: "slack", contactKey:
"<Slack user id>" }` links the caller. There is no UI for it yet. Prove the
person owns that Slack id first (for example with Sign in with Slack): the
route itself checks nothing.

### Use Postgres state instead of memory

`@chat-adapter/state-pg` is in `package.json`. Swapping it in for
`createMemoryState()` would need its tables in a module migration, with RLS
on and no policies (golden rule #1), listed in `database.tables`.

## Traps

- **In-memory state.** The bot and its state live in a module-level
  variable. Each serverless instance has its own copy, and a cold start
  forgets thread subscriptions and dedupe. History is safe in chat's tables.
- **Slack retries.** Slack resends an event if it gets no answer in 3
  seconds. The handler answers at once and does the work in `after()`
  (`waitUntil`). Don't await the model before returning.
- **Retries are only deduped in memory.** Pass the event id as
  `messageHandle` if you need dedupe across instances.
- **The model is AI Chat's.** Never pass or hardcode a model id here
  (golden rule #5).
- **The webhook is public.** It must stay behind the signature check. Don't
  add work before `getBot().webhooks.slack(req, …)` verifies the request,
  apart from the env and settings checks.
- **STOP words apply in Slack.** A message that is exactly "stop" (or
  "cancel", "end", "quit", "unsubscribe") opts that Slack user out; "start"
  or "help" opts them back in.
- **Shared threads.** Everyone in a Slack thread shares one chat thread and
  one history. Don't link accounts in shared channels unless that's fine.
