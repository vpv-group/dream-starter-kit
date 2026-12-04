# Slack Adapter: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text.

The adapter has no member pages, screens or widgets. Members talk to it in
Slack. Its only UI is a tab on AI Chat's settings.

## /admin: AI Chat → Settings → Slack

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ AI Chat                                                             [ Save ] │
│ Models │ System Prompts │ Skills │ Knowledge │ Paywall │ Privacy │           │
│ Transcription │ Activity │ Slack │ Sendblue                                  │
├──────────────────────────────────────────────────────────────────────────────┤
│ [x] Enabled                                                                  │
│     Process Slack events. Requires SLACK_BOT_TOKEN + SLACK_SIGNING_SECRET.   │
│ Daily outbound quota  [ 200 ]                                                │
│     Max replies the bot sends per day (0 = unlimited).                       │
└──────────────────────────────────────────────────────────────────────────────┘
```

The Sendblue tab shows only when that adapter is installed.

## In Slack

```
┌──────────────────────────────────────────────────────────┐
│ #support                                                 │
│ Ana: @Dream Assistant how do refunds work?               │
│   └ Dream Assistant: Refunds are available within 30     │
│     days… (reply in the same thread)                     │
└──────────────────────────────────────────────────────────┘
```

The bot's name comes from the Slack app (`slack-app-manifest.json`:
"Dream Assistant"). It answers @mentions in channels and every direct
message.
