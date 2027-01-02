# Vendored: vercel/ai-chatbot

`src/vendor/**` is a snapshot of [vercel/ai-chatbot](https://github.com/vercel/ai-chatbot),
Vercel's Next.js chatbot template: the streaming chat UI, AI Elements, and the
artifacts suite. It powers `/a/chat`. Apache-2.0 (see root `NOTICE`).

> **Naming:** this template used to be branded "Chat SDK". chat-sdk.dev is now a
> different product: the `chat` package and its `@chat-adapter/*` adapters for
> building bots. The kit uses that only in the Slack and Sendblue channel modules
> (`modules/chat-adapter-*`); see `CHANNELS.md`.

- **Upstream commit:** `a8989b522fa3672a2ae52f053105e40993b36ca1` (2026-11-03).
  Previous snapshot: `2becdb4a56e7683ae08aef927cec1c6c52dfad5e` (2026-06-12).
- **Upstream layout mirrored 1:1** under `src/vendor/`:
  `components/{ai-elements,chat,ui}`, `hooks`, `lib`, `artifacts`.

## Why vendored

The template is an app, not a library, so there's no npm package to depend on.
Vendoring lets us patch it against the kit's Supabase backend and AI Gateway
while keeping the option to re-snapshot upstream as a clean diff.

## Re-snapshotting upstream

Do it as a three-way merge so the kit's adaptations carry over and every upstream
change comes in. Use any scratch directory (`$S` below):

1. Clone upstream and export both snapshots, the one recorded above (base) and
   the new one (theirs):

   ```bash
   git clone https://github.com/vercel/ai-chatbot $S/ai-chatbot
   for v in base:<old-commit> theirs:<new-commit>; do
     mkdir -p $S/snap/${v%%:*}
     git -C $S/ai-chatbot archive ${v##*:} components hooks lib artifacts app \
       | tar -x -C $S/snap/${v%%:*}
     python3 -I scripts/vendor-codemod.py $S/snap/${v%%:*}
   done
   ```

2. Format both snapshots with the kit's Prettier (upstream uses Biome). Copy them
   under this package first so the config resolves (`src/__snap/`, then
   `pnpm exec prettier --write "src/__snap/**/*.{ts,tsx,js}"`), and move them back
   out. Without this, every file conflicts on formatting.
3. For each upstream file under `components hooks lib artifacts`:
   - It exists in `src/vendor/`: run
     `git merge-file -L kit -L base -L upstream src/vendor/<f> $S/snap/base/<f> $S/snap/theirs/<f>`.
   - It is new upstream: copy it in.
   - It is under **Deleted** below: skip it.
4. Resolve the conflicts with the hand adaptations below in mind. Port changes to
   upstream's `app/(chat)/api/*` routes into `src/server/index.ts` by hand
   (`diff -u $S/snap/base/app $S/snap/theirs/app` shows them).
5. Run `pnpm typecheck && pnpm lint` in this package,
   `pnpm -F @acme/web-e2e test:e2e src/chat.spec.ts` (it uses the mock models),
   and update the commits above and in `NOTICE`.

### Mechanical rewrites (`scripts/vendor-codemod.py`)

- **Imports:** upstream uses `@/…` path aliases. We use **relative imports**
  (Turbopack doesn't resolve a package.json `imports`/`#` map through a
  transpiled workspace package: tsc does, the bundler doesn't). The codemod
  rewrites `@/{components,hooks,lib,artifacts}/X` to the relative path by file
  depth.
- `from "framer-motion"` → `from "motion/react"`.
- `import cx from "classnames"` / `import cn from "classnames"` →
  `import { clsx as cx/cn } from "clsx"`.
- URL bases: `${NEXT_PUBLIC_BASE_PATH}/api/…` → `${API_BASE}/…`, `/api/chat` →
  `/stream`, `/api/chat?id=` → `/thread?id=`, `/chat/<id>` → `${CHAT_PATH}/<id>`
  (constants in `src/vendor/lib/constants.ts`).
- `zod` → `zod/v4`.
- **Toasts:** `import { toast } from "sonner"` → `from "@acme/ui/toast"`. The
  app's `<Toaster>` comes from `@acme/ui`, and a direct `sonner` import can
  resolve to a second copy of sonner whose toasts never show. This module
  doesn't depend on `sonner` for that reason.

### Hand adaptations (kit-specific: re-apply after a re-snapshot)

- **DB:** `lib/db/schema.ts` is plain types (not Drizzle). `lib/db/queries.ts`
  runs every query through a passed-in RLS-scoped Supabase client against the
  `mod_chat_*` tables, mapping snake_case → camelCase. Messages persist both
  structured `parts` and a plain-text `content` projection (native screens read
  `content`). Upstream's ownership checks are RLS here; `voteMessage` also
  checks the message belongs to the chat (upstream #1560).
- **Auth:** `next-auth` `Session` → `ToolSession` (`lib/types.ts`):
  `{ user: { id }, db }`. Tool and document-handler DB calls take `session.db`.
  `artifacts/actions.ts` fetches the authed `/suggestions` route instead of being
  a server action.
- **Models:** staff curate the catalog on Modules → AI Chat → Models (served
  by `GET /models`); `lib/ai/models.ts` keeps `@acme/config`'s `CHAT_MODELS` as
  the default and what the picker shows until that loads (golden rule #5).
  Upstream's per-model `gatewayOrder` and demo model list are dropped;
  `getModelAvailability` (the slow-model health check) is kept and takes any
  slug. `multimodal-input.tsx`'s picker lists only the server's models.
  `lib/ai/providers.ts`: `resolveModelId(id, allowed, fallback)` checks a
  request against the catalog, every model it hands out carries the Privacy
  tab's gateway options (`setGatewayPrivacy`, applied through
  `defaultSettingsMiddleware`), titles use `ROUTING_AI_MODEL`, and under
  `isTestEnvironment` (`PLAYWRIGHT`, as the E2E server sets) upstream's mock
  models answer. `lib/ai/models.mock.ts` also echoes the sources and unlock
  links the prompt gave it, and plays a scripted admin assistant (tool
  calls that wait for Confirm) and a call of the test-only provided write
  tool (`src/server/test-tools.ts`, offered only under the same switch), for
  the E2E specs. `lib/ai/generate-title.ts` drops
  upstream's gateway order.
- **Routes:** the upstream `app/(chat)/api/*` handlers are re-expressed as the
  dispatcher route table in `src/server/index.ts` (ids via query strings). The
  stream route adds the kit's skill routing and channel-aware system prompt, the
  `maxOutputTokens` cap and the native screens' legacy body, and keeps upstream's
  waiting status ("Waiting…" → "Thinking…", with a model health check after 9s).
  Its `onError` turns gateway failures into readable messages (credit card
  required, rejected key) instead of upstream's generic one.
- **Storage:** `/files/upload` uses the `chat-uploads` Supabase bucket (host
  migration) and signed URLs, not Vercel Blob.
- **Where a chat came from:** `lib/db/schema.ts` and `queries.ts` carry the
  thread's `channel`, and `sidebar-history-item.tsx` renders the slot of the
  module that started it before the title (`sourceSlot`).
- **UI:** `components/chat/chat-header.tsx`, `sidebar-history.tsx` and
  `sidebar-history-item.tsx` render inside the kit's app shell (an in-page
  history panel on lg+, a sheet on mobile) instead of upstream's sidebar.
  `multimodal-input.tsx` adds the voice button (kit addition, `/transcribe`).
  `sheet-editor.tsx` uses react-data-grid 7's `renderTextEditor` and
  `setActivePosition`. `hooks/use-active-chat.tsx` drops an empty assistant
  message when a turn fails before the model writes anything.
- **Welcome (kit addition):** `components/chat/greeting.tsx` and
  `suggested-actions.tsx` read the empty chat's title, text and suggested
  questions from `GET /config` (Modules → AI Chat → Settings → Welcome,
  `src/welcome.ts`) instead of the template's fixed text and its four demo
  questions (`lib/constants.ts` `suggestions`, still used by the unused
  `preview.tsx`).
- **Placeholder:** `multimodal-input.tsx` and `preview.tsx` say "Ask" and the
  app's name instead of "Ask anything...".
- **Paywall (kit addition):** `components/chat/paywall-notice.tsx` shows the
  free messages left under the composer and, once blocked, the paywall card
  in its place (`multimodal-input.tsx`); `use-active-chat.tsx` turns the stream
  route's 402 back into the composer text and refreshes `/config` after each
  turn.
- **Links:** `ai-elements/message.tsx` passes Streamdown a `linkSafety` check
  that opens links to this site (sources, unlock links) without the "open
  external link?" dialog.
- **CSS:** upstream `app/globals.css` editor/animation extras live in
  `src/vendor/styles.css`, imported by the chat screen.

### Deleted (not vendored)

`components/{chat/app-sidebar,chat/sidebar-toggle,chat/sidebar-user-nav,chat/auth-form,chat/sign-out-form}.tsx`,
`components/ui/sidebar.tsx` (the host shell owns the app sidebar),
`components/theme-provider.tsx`, `lib/ai/entitlements.ts`, `lib/ratelimit.ts`
(the dispatcher rate-limits), `lib/ai/models.test.ts`, `lib/db/{migrate,utils}.ts`,
`lib/db/migrations/`, and the redis-backed resumable-stream path
(`use-auto-resume` is a no-op stub).

### Stubbed for this phase

- **Public chat sharing / visibility:** `use-chat-visibility` returns private;
  the column exists for forward-compat.
- **Resumable streams:** need redis.
- **Image artifacts:** render and DB kind kept, but no image-generation handler
  is registered (no gateway image model wired yet).

## Lint / typecheck

`src/vendor/**` has relaxed stylistic/strictness ESLint rules (see
`eslint.config.ts`) so the snapshot stays close to upstream; bundle-safety rules
still apply. `lib/editor/diff.js` carries `// @ts-nocheck` (upstream JS).
