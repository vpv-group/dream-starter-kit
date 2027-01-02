# AI Chat module

The in-app assistant at `/a/chat` (web and mobile), its Slack and SMS channels
(`CHANNELS.md`), and the vendored chat UI (`VENDOR.md`). Everything staff tune
lives on **Modules → AI Chat → Settings** in `/admin`
(`src/payload/settings.ts`; the server reads it through
`src/server/settings.ts`, which fills defaults).

## Settings tabs

| Tab            | What it does                                                                                                                                                                                                                                                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Models         | The models members can pick, by AI Gateway slug (checked against the gateway's public model list on save), the default, and how many earlier messages go with each one. Links to the [model list](https://vercel.com/ai-gateway/models). Empty falls back to `@acme/config`. |
| System Prompts | The universal prompt and per-channel sub-prompts.                                                                                                                                                                                                                            |
| Skills         | Skill routing on/off and how messages are matched (Routing). The personas are the **Skills** tab at the top of the page.                                                                                                                                                     |
| Welcome        | What an empty chat shows before the first message: a title, a line of text and up to four suggested questions (none by default).                                                                                                                                             |
| Knowledge      | Answer from CMS content: which collections, their page URLs, passages per answer, minimum match. Shows the index and **Index Changes Now** / **Rebuild Index**.                                                                                                              |
| Paywall        | Hard, soft and metered paywalls (any combination), and the message and button a blocked member sees.                                                                                                                                                                         |
| Privacy        | AI Gateway routing: never let providers train on chats (on by default), zero data retention (paid Vercel plans).                                                                                                                                                             |
| Transcription  | Voice input.                                                                                                                                                                                                                                                                 |
| Activity       | The paywall's last 30 days: members reached, blocks, locked-content answers, upgrade clicks, conversions.                                                                                                                                                                    |

Tabs, rows and collapsibles only arrange the page: moving a field between
them changes no stored data. Help with links uses Payload's field
`Description` slot, and the two live panels (Knowledge, Activity) are `ui`
fields with Payload's `field-type` spacing (`src/admin`).

## The native chat

The iOS and Android screen (`src/native/`) opens on the newest chat, with the
others behind the menu button and the header and message field floating over
the messages (Liquid Glass on iOS 26, solid elsewhere). It talks
to the same routes as the web chat and does the same things:

- Answers appear while they are written, with Markdown, tables, code colors,
  formulas and Mermaid diagrams. Long-press a message to copy it, edit it
  (yours) or rate it (the assistant's).
- Documents show as a card with copy and share. Tap one to open it full
  screen: versions, changes, restore, editing (text, code and sheets),
  suggestions, requests for a change, and Run for Python.
- "+" takes or picks photos, changes the model and starts a new chat. The
  microphone appears when Transcription is on. `/` lists `/new`, `/model`,
  `/theme` and `/delete`.
- A tool that changes something waits for the person's Allow on a card.
- The empty chat's welcome, the free-message count and the paywall's own
  words, with the time the member can write again.

It brings native packages (camera and photos, microphone, clipboard, web
view) and its own permission texts (`app.plugin.js`), so **installing this
version needs a new native build**. Formulas, diagrams and Python run in a
web view that loads its libraries from the jsDelivr CDN and need a
connection.

The logo at the top is `assets/chat-logo.png` (`@2x`, `@3x`), a copy of the
app's `tab-home.png` glyph: swap both when you rebrand.

## Admin assistant

A Sidekick-style panel in `/admin` (manifest `admin.assistant`; the kit
docks it, docs/MODULES.md → The admin assistant). It opens from the header
button (⌘/Ctrl + I) or the composer on Home, and can expand across the page.

- **Route:** `POST /api/mod/chat/assistant` (`src/server/assistant.ts`):
  - staff only, 20 turns a minute, `AI_MAX_OUTPUT_TOKENS`, 8 steps;
  - the model from these settings;
  - no paywall for staff.
- **Tools:** the kit's MCP tools through `ctx.host.mcp` (kit ≥ 2.10), as the
  staff member:
  - reads run straight away;
  - every other tool waits for **Confirm** (AI SDK tool approval);
  - deletes and pushes ask again;
  - each call is audited as `chat.assistant.tool`.
- **Conversations** are ordinary chat threads, so they show in `/a/chat`
  too. `PATCH /thread` renames one.
- **UI:** `src/admin/assistant` (Payload components and `assistant.css`).
- **Tests:** under Playwright the mock model plays a scripted assistant
  (`src/vendor/lib/ai/models.mock.ts`). The spec is
  `tooling/web-e2e/src/admin-assistant.spec.ts`.

## Knowledge (answering from your content)

- **Index:** `mod_chat_content_chunks` (pgvector). Supabase Cron calls
  `GET /api/mod/chat/cron/index` every 5 minutes. It embeds new and changed
  published items of the chosen collections (25 per run, through the AI
  Gateway with `DEFAULT_EMBEDDING_MODEL`) and removes deleted, trashed or
  unpublished ones. Text comes from every text, textarea and rich-text field,
  including inside groups, arrays and blocks.
- **Access:** each passage keeps its item's **Access Level**. Retrieval
  (`src/server/knowledge`) gives the model the full text only of content the
  member can open. Members with a paid plan come from the host's
  `getViewerEntitlement`, which is billing when installed.
- **Locked content:** with the **soft paywall** on, a locked match adds either
  a short excerpt to summarize in at most two sentences or just its title,
  plus a link to its page. That page shows billing's paywall over the blurred
  body. With the soft paywall off, locked content is never used.
- **Links:** sources link to their page with a URL text fragment
  (`#:~:text=…`), so the browser scrolls to and highlights the passage.

## Paywall

- **Hard:** only members with a paid plan (or, optionally, any registered
  account) can chat.
- **Metered:** members without a paid plan get N free messages per
  day/week/month/year/lifetime. The composer shows how many are left.
  **Rolling Hours** is the usage-limit style instead of a calendar period:
  each message counts for a set number of hours after it was sent (say 20
  messages per 5 hours), with an optional second cap over any 7 days. A
  blocked member is told when they can write again (web, native and
  channel replies).
- **Hard + metered:** a free trial, then the hard paywall.
- **Soft:** see Knowledge.

Members with a paid plan are never limited. A blocked message gets a `402`
from `POST /stream` and the composer becomes the upgrade card. Every block,
locked-content answer, upgrade click and conversion (a member who hit the
paywall and now has a paid plan) is recorded in `mod_chat_paywall_events`
for the Activity tab.

## Tests

- `pnpm -F @acme/mod-chat test`: text extraction, chunking, gating, the
  prompt block and the paywall rules.
- `tooling/web-e2e/src/chat.spec.ts` and `chat-paywall.spec.ts`: the chat,
  knowledge and paywall end to end with the mock models (no AI Gateway key).
- `tooling/web-e2e/src/chat-tool-approval.spec.ts`: the Allow/Deny card for
  a provided `write` tool, with a test-only tool (`src/server/test-tools.ts`)
  that chat offers only under Playwright and that changes nothing.
- `tooling/rls-tests`: the index is server-only; paywall events are
  insert/read-own.
