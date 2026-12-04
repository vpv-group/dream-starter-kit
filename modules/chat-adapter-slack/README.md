# @acme/mod-chat-adapter-slack

The Slack connector: answers in Slack with the AI Chat bot brain (`@acme/mod-chat`). A
signature-verified Events-API webhook normalizes mentions + DMs, runs them
through `handleChannelMessage()` (universal prompt + channel sub-prompts + skill
routing), and replies via `chat.postMessage`.

## Setup

1. Create a Slack app (https://api.slack.com/apps → from manifest) using
   `slack-app-manifest.json` in this folder, or set the scopes/events manually:
   - **Bot scopes:** `app_mentions:read`, `chat:write`, `channels:history`,
     `channels:read`, `groups:history`, `groups:read`, `im:history`, `im:read`,
     `mpim:history`, `mpim:read`, `reactions:read`, `reactions:write`,
     `users:read`.
   - **Event subscriptions:** `app_mention`, `message.channels`,
     `message.groups`, `message.im`, `message.mpim`.
   - **Request URL:** `https://<your-host>/api/mod/chat-adapter-slack/webhook`.
2. Install the app to your workspace and copy the Bot User OAuth token.
3. Set env: `SLACK_BOT_TOKEN` (xoxb-…) and `SLACK_SIGNING_SECRET`.
4. The adapter is enabled by default. Toggle it, and set the daily reply
   quota (200 by default; 0 = unlimited), on the **Slack** tab of **AI Chat
   settings** in `/admin`.

## Channel sub-prompts

Add a `channels: [slack]` entry under **System Prompts** in AI Chat settings
to give Slack replies a distinct voice (e.g. terser, mrkdwn-friendly).

## Out of scope

Socket mode and multi-workspace OAuth. This is webhook + single-workspace. To
use the official `@chat-adapter/slack` package instead of the manual handler,
hand the raw `Request` to its webhook handler in `src/server/index.ts` — the
normalize → `handleChannelMessage` → reply shape is identical.
