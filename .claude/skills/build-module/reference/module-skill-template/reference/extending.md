# {{NAME}}: extending it

## Recipes

### Add a column

1. New migration `supabase/migrations/NNN_<what>.sql` (never edit a shipped one).
2. Update validators in `src/` and the hooks that select it.
3. `pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs {{SLUG}}`.

### Add a page

1. Component in `src/web/` (and `src/native/`), exported from the entry.
2. Route in `module.config.ts` `routes.web` / `routes.native`; menu entry in `nav` if it needs one.
3. `pnpm mod sync && pnpm mod docs {{SLUG}}`.

TODO: recipes specific to this module (a new notification, a new setting, a
new connector…).

## Traps

TODO: things that look right but break (e.g. a hook that must invalidate two
queries, a trigger that must stay security definer).
