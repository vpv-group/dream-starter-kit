# Sendblue Adapter: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text.

The adapter has no member pages, screens or widgets. People talk to it by
text message. Its only UI is a tab on AI Chat's settings.

## /admin: AI Chat → Settings → Sendblue

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ AI Chat                                                             [ Save ] │
│ Models │ System Prompts │ Skills │ Knowledge │ Paywall │ Privacy │           │
│ Transcription │ Activity │ Slack │ Sendblue                                  │
├──────────────────────────────────────────────────────────────────────────────┤
│ [x] Enabled                                                                  │
│     Process Sendblue webhooks. Requires SENDBLUE_API_KEY/SECRET/FROM_NUMBER. │
│                                                                              │
│ Daily Outbound Quota                                                         │
│ [ 200                ]                                                       │
│ Max outbound messages per from-number per day (0 = unlimited).               │
└──────────────────────────────────────────────────────────────────────────────┘
```

The Slack tab shows only when that adapter is installed.

## On the phone

```
┌──────────────────────────────────┐
│ +1 555 0100                      │
├──────────────────────────────────┤
│ ┌──────────────────────┐         │
│ │ How do refunds work? │         │
│ └──────────────────────┘         │
│         ┌──────────────────────┐ │
│         │ Refunds are available│ │
│         │ within 30 days…      │ │
│         └──────────────────────┘ │
│ ┌──────┐                         │
│ │ STOP │                         │
│ └──────┘                         │
│         ┌──────────────────────┐ │
│         │ You're unsubscribed  │ │
│         │ and won't get more   │ │
│         │ messages.            │ │
│         └──────────────────────┘ │
│ ┌──────┐                         │
│ │ HELP │                         │
│ └──────┘                         │
│         ┌──────────────────────┐ │
│         │ Reply STOP to        │ │
│         │ unsubscribe.         │ │
│         │ Otherwise, just tell │ │
│         │ me what you need.    │ │
│         └──────────────────────┘ │
└──────────────────────────────────┘
```

Reply texts are in `modules/chat/src/server/channel.ts`. HELP from an
opted-out contact also opts them back in.
