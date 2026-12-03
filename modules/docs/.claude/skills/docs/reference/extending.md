# Docs: extending it

Docs content is a Payload collection, so schema changes are Payload
migrations, not Supabase SQL.

## Recipes

### Add a field

1. Add it to `src/payload/collections/Pages.ts`.
2. `pnpm cms:gen-types` (updates `ModDocsPage` in `@acme/cms`).
3. `pnpm mod payload-migrate docs <desc>` writes a Payload migration into
   `src/payload/migrations/` and the index. Never hand-edit those files.
4. If synced pages should fill it, map a front matter key in
   `src/server/sync.ts` (`data_`).
5. Show it in `src/web-server/docs-detail-page.tsx` or the shell.
6. `pnpm mod sync && pnpm mod docs docs`.

### Add a page

1. Component in `src/web-server/` (Server Component, Local API allowed) or
   `src/web/` (client), exported from the entry.
2. Route in `module.config.ts` `routes.web` with `area: "public"`,
   `mount: "/docs"` and `rsc: true` for server pages.
3. `pnpm mod sync && pnpm mod docs docs`.

### Add a setting

1. Add the field to `src/payload/settings.ts` and to `DocsSettings`.
2. Read it with `getModuleSettings<DocsSettings>(payload, settings)`.
3. Secrets (tokens) go in env (`.env.example` and `packages/config`), never
   in settings.

### Map more front matter

Edit the loop in `syncDocsFromGitHub`. Front matter is parsed by
`gray-matter`; check each value's type before using it, as the existing keys
do. Bump nothing else: a changed file has a new SHA and is re-synced.

### Run the sync from CI or a webhook

`POST /api/mod/docs/sync` with a staff user's Bearer token. It returns
`{ ok, created, updated, skipped, unpublished }`, or 403 / 500. To sync on a
schedule, add a `publicRoutes` cron route that checks `isCronRequest` and a
`kit_register_app_schedule` migration (see the reminders module), and
unregister it in a `supabase/drop.sql`.

### Swap keyword search for embeddings

Replace `scoreDocs` in `src/server/index.ts`. `/search` and `/ask` both use
it; keep the response shapes (`{ results: [{ title, slug, excerpt,
category }] }`, and the streamed UI message response) so the client islands
don't change.

### Fix the page titles

Exporting `generateMetadata` and `metadata` from `src/web-server/index.ts`
isn't enough: the generated stubs under `apps/nextjs/src/app/(frontend)/(public)/docs/`
re-export only `default`. It needs a stub generator change in `tooling/mod`
or another way to set the title.

## Traps

- Keep `src/web` client-safe. The RSC pages import its islands; Payload and
  `node:` modules belong in `src/web-server` or `src/server`.
- Every Local API call inside a Payload hook passes `req` (the sync does).
  Without it the call runs outside the save's transaction and can deadlock
  the pool.
- The settings hook writes back to the same global. Keep the
  `context.skipDocsSync` guard or the save loops.
- The Local API skips access control by default. Any new read for public
  pages must filter `_status: published` itself.
- `/ask` must stay in `routes` (signed in, rate-limited), never
  `publicRoutes`. Golden rule 6: no anonymous AI traffic.
- Use `DEFAULT_AI_MODEL` and `AI_MAX_OUTPUT_TOKENS`; don't hard-code a model.
- Slugs are unique across manual and synced pages. A synced file whose slug
  matches a manual page makes the create fail and stops the sync.
- Rich text renders through `RichText` from `@acme/ui/rich-text`, never
  Payload's bare renderer.
