# AI Chat: extending it

## Recipes

### Add a column

1. New migration `supabase/migrations/009_<what>.sql` (never edit a shipped
   one). Keep it compatible with the previous release (expand first).
2. Update `src/vendor/lib/db/schema.ts` and the snake_case ↔ camelCase
   mapping in `src/vendor/lib/db/queries.ts`, and `src/hooks/use-chat.ts` if
   native reads it.
3. `pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs chat`.

### Add a table

1. Name it `mod_chat_<thing>` and add it to `database.tables`.
2. Member data: RLS on, own-row policies on `(select auth.uid())`, and a
   restrictive no-anon policy (copy `mod_chat_paywall_events: no anon` from
   008). Server-only data: RLS on and no policies.
3. Add it to `supabase/drop.sql`, and add RLS cases in `tooling/rls-tests`.

### Add a page

1. Component in `src/web/` (and `src/native/`), exported from the entry.
2. Route in `module.config.ts` `routes.web` / `routes.native`; menu entry in
   `nav` if it needs one.
3. `pnpm mod sync && pnpm mod docs chat`.

### Add a model

- **For one site:** Modules → AI Chat → Settings → Models → Add Model. Paste
  the AI Gateway slug (`provider/model`). Saving checks the slug against the
  gateway's public list (`validateChatModelSlug`,
  `src/payload/gateway-catalog.ts`). Pick it as Default Model if you want.
- **For every new site (the default list):** add it to `CHAT_MODELS` in
  `packages/config/src/constants.ts`. That list is the Models field's
  `defaultValue` and the fallback when the saved list is empty
  (`resolveChatSettings`). Sites that already saved the page keep their list.
- **Changing a default slug** (`DEFAULT_AI_MODEL`, `ROUTING_AI_MODEL`):
  settings selects that store a model are Postgres enums. Keep the old slug
  in `RETIRED_CHAT_MODELS`, and add a Payload migration
  (`pnpm mod payload-migrate chat`), as
  `src/payload/migrations/20261129_165536_mod_chat_ai_models_5_5.ts` did.
- Anywhere in code, get the model from `loadChatSettings(payload)`
  (`defaultModel`, `models`, `llmFallbackModel`, `transcriptionModel`) or
  from `@acme/config`, and check a client's choice with `resolveModelId`.

### Add a skill or a trigger

- Staff: AI Chat → Skills → Create. Fill Name, Persona Prompt, Description
  (the LLM fallback reads it), Priority (lower wins ties) and Triggers
  (Keyword, Synonym or Regex, with a weight). Turn on Settings → Skills →
  Enable Skill Routing (off by default).
- How scoring works (`src/server/routing.ts`): each keyword or synonym that
  matches a word adds its weight; patterns with a space match as a phrase;
  regexes are case-insensitive. The top score must reach Keyword Threshold
  (default 0.6). Otherwise, with the fallback on, the routing model picks
  from the top 8 partial matches. An active skill stays for Stickiness turns
  unless another skill scores 1.5× the threshold.
- To add a demo skill for new sites, add it to `src/payload/seed.ts`.
- A new field on the collection: edit `src/payload/collections/Skills.ts`,
  then `pnpm mod payload-migrate chat`, and read it in `loadSkills`.

### Add a knowledge source

1. Staff: Settings → Knowledge → Collections → add the collection slug, a
   Label and a Page URL (`/posts/{slug}`; only `{slug}` and `{id}` are
   filled, and `{slug}` falls back to the id).
   Save, then Index Changes Now.
2. Text comes from every text, textarea and rich-text field, including in
   groups, arrays and blocks (`extractText`, `src/server/knowledge/text.ts`).
   Slug fields are skipped.
3. Gating uses the document's `accessLevel` field (`public`, `members`,
   `premium`); anything else counts as public. A collection without that
   field is answered in full to everyone.
4. Drafts: only published versions are indexed when the collection has
   drafts.
5. To ship a source by default, add it to `DEFAULT_KNOWLEDGE_SOURCES` in
   `src/payload/settings.ts`.

### Write a new channel adapter

Read `CHANNELS.md` first; the two shipped adapters are the templates
(`modules/chat-adapter-slack`, `modules/chat-adapter-sendblue`).

1. `pnpm mod create chat-adapter-<channel>`, then trim it to server only:
   no routes, nav, widgets or tables; `requires: ["chat"]`,
   `server.publicRoutes: true`, `cms.settingsTabFor: "chat"`.
2. Add the channel's slug to `CHAT_CHANNELS` in
   `packages/config/src/constants.ts` if it isn't there. That slug is what
   Channel Sub-Prompts target.
3. Settings: `src/payload/settings.ts` with `defineAdapterSettings({ target:
"chat", … })` and at least an `enabled` checkbox. It appears as a tab on
   AI Chat's settings. Run `pnpm mod payload-migrate chat-adapter-<channel>`.
4. Secrets: add the env vars to `packages/config/src/env.ts`,
   `.env.example` and `turbo.json` (the shipped adapters keep theirs in the
   core schema).
5. `src/server/index.ts` (first line `import "server-only"`): export
   `publicRoutes["POST /webhook"]`. In it:
   - return 503 when the env vars are missing;
   - read settings with `getAdapterSettings`; return 200 and do nothing when
     disabled;
   - verify the platform's signature (the Chat SDK adapter does this for
     Slack and Sendblue);
   - normalize the message to `threadKey` (one per conversation),
     `contactKey` (one per sender) and `text`;
   - call `handleChannelMessage({ channel, threadKey, contactKey, text,
displayName, quotaKey?, dailyQuota? }, messageHandle?)`;
   - post `replyText` back when it isn't null;
   - answer the webhook quickly and do the work in `after()` (the adapters
     pass `waitUntil: (task) => after(() => task)`).
6. Pass the platform's message id as `messageHandle` so
   `mod_chat_processed_inbound` dedupes retries across server instances.
   The shipped adapters don't, and rely on the SDK's in-memory dedupe.
7. For SMS-like channels pass `quotaKey` (the sending number) and
   `dailyQuota`. STOP and HELP handling is already in `handleChannelMessage`.
8. `pnpm mod sync && pnpm mod docs chat-adapter-<channel>`, and write the
   module's skill.

### Add an assistant tool

The admin assistant has no tools of its own. It uses the kit's MCP tools
in-process through `ctx.host.mcp.connect({ auditAction })`
(`src/server/assistant.ts`), as the signed-in staff member, and
`assistantTools` (`src/server/assistant-tools.ts`) turns each into an AI SDK
tool.

1. Add the tool to the MCP server: a module with `server.mcp: true` and an
   `mcp` export (tools prefixed `<slug>_`), or a core tool in `packages/mcp`.
   See `docs/MCP.md` and `docs/MODULES.md`.
2. Set `annotations: { readOnlyHint: true }` on tools that only read. Every
   other tool waits for Confirm.
3. If it deletes or sends something to people, make sure `isHighRisk` in
   `src/admin/assistant/tool-labels.ts` catches the name (it matches
   `delete` and `notify_create` / `notify_schedule`), so it asks twice.
4. Add a plain label in `toolLabel` and, for writes, a link in
   `recordHref`. Add cases to `tests/assistant.test.ts`.
5. Tool output is cut at 8,000 characters (`TOOL_OUTPUT_LIMIT`).

### Add a setting

1. Add the field to the right tab in `src/payload/settings.ts` and to the
   `ChatSettings` type.
2. If it has a default the server relies on, fill it in
   `resolveChatSettings` (`src/server/settings.ts`): groups and arrays saved
   before the field existed read as empty.
3. `pnpm mod payload-migrate chat && pnpm mod docs chat`.

## Traps

- **Hardcoded model ids.** Golden rule #5: model slugs live in
  `@acme/config` and the Models tab. Read them from `loadChatSettings` or
  `@acme/config`. The Sendblue adapter's `"openai/whisper-1"` is an example
  of what not to do.
- **AI routes must stay authed and rate-limited** (golden rule #6). Put new
  AI routes in `routes` (signed-in, rate-limited by the dispatcher), never in
  `publicRoutes`. Keep `maxOutputTokens: AI_MAX_OUTPUT_TOKENS`. A public
  webhook that calls the model must verify a signature first.
- **Anonymous users are blocked from chat tables** by restrictive policies.
  Anonymous sessions have role `authenticated`, so an own-row policy alone
  lets them in. Any new member table needs its own no-anon policy.
  `isStaff` in `src/server/http.ts` also refuses anonymous users.
- **Call `loadChatSettings` before using a model.** It sets the Privacy
  tab's gateway options on every model `getLanguageModel` hands out. Code
  that builds a model another way (as `classifyWithLlm` does with a plain
  slug) skips the Privacy options and the Playwright mock models.
- **The service-role client** (`getServiceClient`) bypasses RLS. Use it only
  for server-only tables, cross-member counts, or webhooks with no session.
  Don't hand its results to a member without filtering.
- **Knowledge sources are free text.** The indexer reads with
  `overrideAccess: true`. Adding a collection with private fields (for
  example `users`) would put them in answers.
- **Adapters keep in-memory state.** The Chat SDK bots use
  `createMemoryState()` and live in a module-level variable. On serverless
  each instance has its own copy: dedupe and thread subscriptions are lost on
  a cold start (a Slack follow-up may need a new mention). Sendblue's bot is
  built once with the first `dailyOutboundQuota` and keeps it until the
  instance restarts. Conversation history is safe: it is in `mod_chat_*`.
- **Other in-memory caches:** skills (30 s), the gateway model list (1 h)
  and the privacy options are per instance.
- **Two thread writers.** Web uses the vendored queries
  (`src/vendor/lib/db/queries.ts`); native and channels insert into
  `mod_chat_messages` directly. Keep both `parts` and the plain-text
  `content` filled: native screens read `content`.
- **Assistant threads are ordinary threads.** They show in `/a/chat` and in
  the native list too.
- **Vendored code:** changes under `src/vendor/` must be listed in
  `VENDOR.md` → Hand adaptations, or the next re-snapshot loses them.
- **The `mod_chat_channel_threads` entry** in `database.tables` must stay
  until a contract release, even though 005 dropped the table.
