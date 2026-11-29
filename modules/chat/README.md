# AI Chat module

The in-app assistant at `/a/chat` (web and mobile), its Slack and SMS channels
(`CHANNELS.md`), and the vendored chat UI (`VENDOR.md`). Everything staff tune
lives on **Modules → AI Chat → Settings** in `/admin`
(`src/payload/settings.ts`; the server reads it through
`src/server/settings.ts`, which fills defaults).

## Settings tabs

| Tab            | What it does                                                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General        | How many earlier messages go to the model.                                                                                                                                                                                       |
| Models         | The models members can pick, by AI Gateway slug (checked against the gateway's public model list on save), and the default. Links to the [model list](https://vercel.com/ai-gateway/models). Empty falls back to `@acme/config`. |
| System Prompts | The universal prompt and per-channel sub-prompts.                                                                                                                                                                                |
| Skills         | Skill routing on/off; the personas are the **Chat Skills** list.                                                                                                                                                                 |
| Routing        | How a message is matched to a skill.                                                                                                                                                                                             |
| Knowledge      | Answer from CMS content: which collections, their page URLs, passages per answer, minimum match. Shows the index and **Index Changes Now** / **Rebuild Index**.                                                                  |
| Paywall        | Hard, soft and metered paywalls (any combination), the blocked message and the upgrade button.                                                                                                                                   |
| Privacy        | AI Gateway routing: never let providers train on chats (on by default), zero data retention (paid Vercel plans).                                                                                                                 |
| Transcription  | Voice input.                                                                                                                                                                                                                     |
| Activity       | The paywall's last 30 days: members reached, blocks, locked-content answers, upgrade clicks, conversions.                                                                                                                        |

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
- `tooling/rls-tests`: the index is server-only; paywall events are
  insert/read-own.
