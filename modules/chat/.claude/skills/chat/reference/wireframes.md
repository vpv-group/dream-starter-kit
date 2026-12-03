# AI Chat: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text. Widgets are drawn at each size they support
(1x1, 2x1, 2x2; one grid cell is about 20 columns by 6 lines here).

Icons are written in brackets: `[+]` attach, `[mic]` voice, `[↑]` send,
`[■]` stop, `[hist]` history. The web screens are the vendored
vercel/ai-chatbot UI (`src/vendor/components/chat/`), so small details may
change on a re-snapshot (`VENDOR.md`).

## `/a/chat`: new chat (lg and up)

`ChatScreen` (`src/web/chat-screen.tsx`). The list page and the thread page
render the same screen; the thread id comes from the URL.

```
┌──────────────────────┬───────────────────────────────────────────────────────┐
│ [ + New chat ]       │                                                       │
│                      │                What can I help with?                  │
│ History              │      Ask a question, write code, or explore ideas.    │
│ Today                │                                                       │
│   Pricing question   │ ┌───────────────────────────┐┌──────────────────────┐ │
│   Draft newsletter   │ │ What are the advantages   ││ Write code to        │ │
│ Yesterday            │ │ of using Next.js?         ││ demonstrate Dijkstra…│ │
│   Bug in checkout    │ └───────────────────────────┘└──────────────────────┘ │
│ Last 7 days          │ ┌───────────────────────────┐┌──────────────────────┐ │
│   …                  │ │ Help me write an essay    ││ What is the weather  │ │
│ Last 30 days         │ │ about Silicon Valley      ││ in San Francisco?    │ │
│ Older                │ └───────────────────────────┘└──────────────────────┘ │
│                      │ ┌───────────────────────────────────────────────────┐ │
│                      │ │ Ask anything...                                   │ │
│                      │ │                                                   │ │
│                      │ │ [+] [mic] Claude Sonnet 5.5 ▾                 [↑] │ │
│                      │ └───────────────────────────────────────────────────┘ │
│                      │ 7 free messages left this month · Upgrade             │
└──────────────────────┴───────────────────────────────────────────────────────┘
```

- `[mic]` shows only when Transcription is on (`GET /config`).
- The free-messages line shows only with the metered paywall on and a member
  without a paid plan.
- History rows have a `⋯` menu with Delete ("Are you absolutely sure?").
- Typing `/` opens the slash menu: new, clear, rename, model, theme, delete,
  purge.

## `/a/chat`: below lg

```
┌──────────────────────────────────────┐
│ [hist]                [ + New chat ] │
├──────────────────────────────────────┤
│         What can I help with?        │
│ Ask a question, write code, or       │
│ explore ideas.                       │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │ Ask anything...                  │ │
│ │ [+] [mic] Claude Sonnet 5.5 ▾ [↑]│ │
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

`[hist]` ("Chat history") opens a left sheet titled "Chats" with the same
History list.

## `/a/chat/[threadId]`: a thread

```
┌──────────────────────┬───────────────────────────────────────────────────────┐
│ [ + New chat ]       │                     ┌───────────────────────────────┐ │
│                      │                     │ Summarise our refund policy   │ │
│ History              │                     │ ┌──────────┐                  │ │
│ Today                │                     │ │ shot.png │ (attachment)     │ │
│ ▸ Refund policy      │                     │ └──────────┘                  │ │
│   Draft newsletter   │                     └───────────────────────────────┘ │
│                      │ ✦ Refunds are available within 30 days of purchase.   │
│                      │   Source: Refund policy  (link to /legal/…#:~:text=…) │
│                      │   ┌───────────────────────────────────────────────┐   │
│                      │   │ ▤ Refund policy summary          (document)   │   │
│                      │   └───────────────────────────────────────────────┘   │
│                      │   [copy] [up] [down]                                  │
│                      │                                                       │
│                      │ ✦ Thinking...                                         │
│                      │ ┌───────────────────────────────────────────────────┐ │
│                      │ │ Ask anything...                                   │ │
│                      │ │ [+] [mic] Claude Sonnet 5.5 ▾                 [■] │ │
│                      │ └───────────────────────────────────────────────────┘ │
└──────────────────────┴───────────────────────────────────────────────────────┘
```

- Waiting status: "Waiting..." then "Thinking..."; after 9 s "Still
  waiting..." or "<model> may be slow or unavailable right now...".
- Editing a user message shows "Editing message · Cancel" above the
  composer and the placeholder "Edit your message...".
- Attachments: JPEG or PNG, up to 5 MB, shown as chips above the text box
  while uploading and after.
- A document opens the artifact panel (text, code, sheet editors) beside the
  thread.

### Model picker (open)

```
┌─────────────────────────────────────┐
│ Search models...                    │
├─────────────────────────────────────┤
│ Available                           │
│ ◆ Claude Sonnet 5.5     [tool][eye] │
│ ◆ Claude Opus 5.5 [tool][eye][brain]│
│ ◆ Claude Haiku 5.5      [tool][eye] │
└─────────────────────────────────────┘
```

Lists only the models from `GET /models` (Models tab), in that order, under
"Available". Icons: "Supports tool use", "Supports vision", "Supports
reasoning", from the gateway's model tags.

### Paywall states

Blocked (hard paywall, or the meter ran out): the card replaces the composer.

```
┌───────────────────────────────────────────────────────┐
│ You've reached the free limit for the chat. Upgrade   │
│ to keep chatting.                                     │
│                                                       │
│ [ Upgrade ]                                           │
└───────────────────────────────────────────────────────┘
```

Metered, still free: the composer as usual plus
`3 free messages left this month · Upgrade` under it. Message and button
come from the Paywall tab ("Message", "Button Label", "Button Link"). Both
links record a `cta_click` (`POST /paywall/click`).

No AI Gateway key (web):

```
┌─────────────────────────────────────────────┐
│ Activate AI Gateway                         │
│ (explains the missing AI_GATEWAY_API_KEY)   │
│                                [ Cancel ]   │
└─────────────────────────────────────────────┘
```

## Native: chat list (`/a/chat`)

```
┌──────────────────────────┐
│ Chat                     │
├──────────────────────────┤
│ [       New chat       ] │
│ Refund policy   [Delete] │
│ ──────────────────────── │
│ Draft newsletter[Delete] │
│ ──────────────────────── │
│ Untitled        [Delete] │
└──────────────────────────┘
```

Empty: "No chats yet." (or "Loading…"). Lists every own thread, including
admin assistant and linked channel threads.

## Native: thread (`/a/chat/[threadId]`)

```
┌──────────────────────────┐
│ Chat                     │
├──────────────────────────┤
│        ┌───────────────┐ │
│        │ Hi, what's    │ │
│        │ new?          │ │
│        └───────────────┘ │
│ ┌───────────────┐        │
│ │ Here's what…  │        │
│ └───────────────┘        │
│ Assistant is thinking…   │
├──────────────────────────┤
│ [Message…       ] [Send] │
└──────────────────────────┘
```

Buffered, not streamed. No model picker, attachments, voice or paywall UI.

## Widget: AI Chat

1x1, web (`src/web/chat-widget.tsx`):

```
┌──────────────────┐
│ AI Chat          │
│ 3 threads        │
│         [ Open ] │
│                  │
└──────────────────┘
```

"Start a chat" when there are none, "—" while loading.

1x1, native (`src/native/chat-widget.tsx`), the whole card opens `/a/chat`:

```
┌──────────────────┐
│ AI Chat          │
│ Start a chat     │
└──────────────────┘
```

## /admin: Modules → AI Chat → Settings

The AI Chat sidebar group has Overview, Skills and Settings. The settings
page has tabs; adapters add their own tabs at the end.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ AI Chat                                                             [ Save ] │
│ Models │ System Prompts │ Skills │ Knowledge │ Paywall │ Privacy │           │
│ Transcription │ Activity │ Slack │ Sendblue                                  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Models                                                                       │
│ Shown in this order in the chat's model picker. … AI Gateway model list …    │
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ AI Gateway Slug [anthropic/claude-sonnet-5.5 ]  Name [Claude Sonnet 5.5] │ │
│ │ Description [Fast, capable default with tool use                       ] │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
│ [ Add Model ]                                                                │
│ Default Model [Claude Sonnet 5.5 ▾]   History Length [20]                    │
└──────────────────────────────────────────────────────────────────────────────┘
```

Other tabs, field by field (labels from `src/payload/settings.ts`):

- **System Prompts:** Universal Prompt; Channel Sub-Prompts (Label,
  Channels, Prompt).
- **Skills:** Enable Skill Routing; Routing: Keyword Threshold, Stickiness,
  Ask a Model When Keywords Are Inconclusive, Routing Model.
- **Knowledge:** the Site Content Index panel (below), Answer From Site
  Content, Collections (Collection Slug, Label, Page URL), Passages per
  Answer, Minimum Match.
- **Paywall:** collapsibles Hard Paywall (Enabled, Requires: A Paid Plan /
  A Registered Account), Soft Paywall (Enabled, Locked Content Is Answered
  With), Metered Paywall (Enabled, Free Messages, Per), When a Member Is
  Blocked (Message, Button Label, Button Link).
- **Privacy:** Never Let Providers Train on Chats, Zero Data Retention.
- **Transcription:** Enable Voice Input, Transcription Model, Max Clip Size
  (MB).
- **Activity:** the paywall panel (below).

### Knowledge tab: Site Content Index panel

```
┌──────────────────────────────────────────────────────────────────┐
│ Site Content Index  (On)                                         │
│ New and changed items are indexed every 5 minutes. Save your     │
│ changes before indexing by hand.                                 │
│ 42 items · 318 passages · last indexed 12/3/2026, 10:05:00       │
│ posts: 30 · events: 8 · legal: 4                                 │
│ [ Index Changes Now ]  [ Rebuild Index ]                         │
└──────────────────────────────────────────────────────────────────┘
```

Banners: "Indexed N items, removed M.", errors such as "No collection with
the slug “x”.", and "Add an AI Gateway key (AI_GATEWAY_API_KEY) to index
content."

### Activity tab: paywall panel

```
┌──────────────────────────────────────────────────────────────────┐
│ Paywall, Last 30 Days                                            │
│ Use these to tune the free allowance and the summary style: …    │
│ Members Who Hit the Paywall                                  12  │
│ Stopped by the Hard Paywall                                   4  │
│ Stopped by the Meter                                          9  │
│ Answers From Locked Content                                  15  │
│ Upgrade Clicks                                                6  │
│ Conversions                                                   2  │
│ Conversion Rate                                             17%  │
└──────────────────────────────────────────────────────────────────┘
```

Each row also shows a muted one-line hint.

## /admin: docked assistant

Opens from the header button or ⌘/Ctrl + I, docked beside the page; Expand
spreads it across the page. Empty state:

```
┌──────────────────────────────────────────┐
│ [Recents]          [⚙] [Expand] [Close]  │
│                                          │
│                   ✦                      │
│         Where should we begin?           │
│ ( What needs my attention? )             │
│ ( Draft a post about our latest update ) │
│ ( Which push notifications are           │
│   scheduled? )                           │
│                                          │
│ ┌──────────────────────────────────────┐ │
│ │ Ask anything…                        │ │
│ │ ✦                  [+] [mic] [Send]  │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```

`[⚙]` ("Assistant settings") lists the models under "Model" and links to
"AI Chat Settings".

During a conversation, with a write waiting for approval:

```
┌──────────────────────────────────────────┐
│ Spring sale post ▾  [New chat][⤢][Close] │
│                                  10:42   │
│            ┌───────────────────────────┐ │
│            │ Draft a post about the    │ │
│            │ spring sale               │ │
│            └───────────────────────────┘ │
│ ✓ Search Posts for "sale"                │
│ ┌──────────────────────────────────────┐ │
│ │ Create a post "Spring sale"          │ │
│ │ Nothing changes until you confirm.   │ │
│ │ [ Confirm ]  [ Cancel ]              │ │
│ └──────────────────────────────────────┘ │
│ ┌──────────────────────────────────────┐ │
│ │ Ask anything…              [■ Stop]  │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```

- Deletes and push sends open a second dialog ("This can't be undone from
  here." or "This reaches people's phones.", Confirm).
- After a call: "✓ <label> · Open", "Cancelled: <label>", or "<label>:
  <error>".
- The last reply has Copy, Good response and Bad response buttons.
- Tool labels come from `src/admin/assistant/tool-labels.ts`; the example
  labels above are illustrative.

Conversations view (Recents, or the title button):

```
┌──────────────────────────────────────────┐
│ [‹] Conversations                    [✎] │
│ Today                                    │
│   Spring sale post                2m [⋯] │
│   What needs my attention?        1h [⋯] │
│ Yesterday                                │
│   Coupon for March                1d [⋯] │
└──────────────────────────────────────────┘
```

`[⋯]` → Rename (inline field, Save name / Cancel renaming) or Delete
("Delete this conversation?"). "No conversations yet." when empty.

## /admin Home: composer, stat tile and card

The composer sits under the greeting. Sending opens the assistant full width
with the message; Recents opens it on past conversations. No attachments.

```
┌──────────────────────────────────────────────────────────────┐
│ Ask anything…                                                │
│ ✦ [Recents] │                               [mic] [Send]     │
└──────────────────────────────────────────────────────────────┘
```

Stat tile (on Home by default) and card (`src/admin-server/index.ts`):

```
┌────────────────────┐  ┌──────────────────────────────────────┐
│ Chat Conversations │  │ AI Chat                              │
│ 128                │  │ 128 conversations this week          │
│ This week          │  │ AI Gateway key set                   │
└────────────────────┘  │                  [ AI Chat Settings ]│
                        └──────────────────────────────────────┘
```

Also available on the module's page and in Add Widget: "Messages This Week"
(Sent and received), "Skills" (Enabled), "Channel Contacts" (People on Slack
or SMS). Without a key the card says "No AI Gateway key" (warning), Home
shows the alert "AI Chat has no AI Gateway key" (Review) and the setup step
"Add an AI Gateway key" (Add).
