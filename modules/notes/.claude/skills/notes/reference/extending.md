# Notes: extending it

## Recipes

### Add a column

1. New migration `supabase/migrations/NNN_<what>.sql` (never edit a shipped one).
2. Update validators in `src/` and hooks that select the column.
3. `pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs notes`.

### Add a page

1. Component in `src/web/` (and `src/native/` if needed), export from the entry.
2. Route in `module.config.ts`; `nav` entry if it needs a menu item.
3. `pnpm mod sync && pnpm mod docs notes`.

### Add an MCP tool

1. Add `defineMcpTool({ name: "notes_<action>", asCaller: true, ... })` in
   `src/server/mcp.ts` and append to the `tools` array.
2. Tool names **must** start with `notes_`.
3. Use `ctx.asCaller()` for data access; check `ctx.grant` for partner scoping.
4. Unit-test pure helpers under `src/server/*.test.ts` (no backend).

### Add a notification category

1. Register the category with the notifications module.
2. Add recipient logic to `src/server/notify-recipients.ts` and a test in
   `notify.test.ts`.
3. Call `notify()` from the route or hook that emits the event (after the row
   is saved).

## Traps

- **Preview mode:** staff org preview blocks writes (restrictive RLS) — MCP tools
  using `asCaller()` fail the same way.
- **Share tokens:** store only `sha256` in `mod_notes_share_links`; return the
  raw token once at creation.
- **Plate content:** `content` is a JSON array of nodes, not markdown — use
  `textToPlateValue` or accept `content_json` in MCP.
- **Partners without `authorize`:** modules with `partners: true` but no
  `authorize` hook are hidden from partners entirely.
- **Notes AI:** change `src/server/ai-adapters/` and `src/web/plate/adapters/`
  only — never mount Plate's synced `src/server/ai/*/route.ts` demos (they want
  a browser API key). Model ids come from `@acme/config`, not hardcoded slugs.
