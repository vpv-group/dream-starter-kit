# Dashboard: extending it

Most changes are either a widget in another module, a layout rule in
`src/layout.ts`, or the grid in `src/web/dashboard-page.tsx`.

## Recipes

### Add a column

1. New migration `supabase/migrations/002_<what>.sql` (never edit
   `001_layouts.sql`); keep it expand-only.
2. Update `drop.sql` if you add a table.
3. `pnpm mod sync && pnpm db:reset && pnpm db:gen-types && pnpm mod docs dashboard`.

### Change the layout format

Bump `v` only with a reader for the old shape in `parseLayout`: stored rows
live forever. Add a test in `tests/layout.test.ts`.

### Add a page

1. Component in `src/web/` (and `src/native/`), exported from the entry.
2. Route in `module.config.ts` `routes.web` / `routes.native`; menu entry in `nav` if it needs one.
3. `pnpm mod sync && pnpm mod docs dashboard`.

### Add a widget (in another module)

Full contract: `.claude/skills/build-module/reference/dashboard-widgets.md`.

1. Write the component in that module's `src/web/` (client-safe). It takes
   `ModWidgetProps { size, editing, workspaceId }` and lays itself out for
   each size it supports. Frame it with `DashboardWidgetCard`
   (`@acme/ui/dashboard-widget`). Fetch with the module's own hooks.
2. Export it from `./web` (and a native one from `./native`).
3. In that module's manifest:

   ```ts
   dashboard: {
     member: [{
       id: "upcoming", title: "Upcoming reminders",
       web: "UpcomingWidget", native: "UpcomingWidget",
       sizes: ["1x1", "2x1"], defaultSize: "1x1",
       default: { order: 30 },   // or false: Add widget only
     }],
   },
   ```

4. `pnpm mod sync && pnpm mod docs <slug>`. It shows on `/a` for people who
   haven't customized; others find it in Add widget, marked New.

### Change the default order

Staff do it in /admin (Modules → Dashboard). In code, change each module's
`default.order`. Never edit the generated registries.

### Change the Welcome widget

Edit `src/web/welcome-widget.tsx`; its sizes are in `module.config.ts`.

### Change the getting-started checklist

It's host code: `apps/nextjs/src/components/workspaces/home-getting-started.tsx`
(rendering) and `buildChecklist` in `apps/nextjs/src/lib/workspaces/checklist.ts`
(items), called from the `(app)` layout. It shows only
on `/a`, so moving the dashboard to another path also needs the
`pathname !== "/a"` check changed.

## Traps

- Don't import other modules or `~/mod/*` here. The dashboard must work with
  any set of installed modules.
- Saved layouts hold widget keys (`<slug>:<id>`). Renaming a widget id drops
  it from every saved layout; add a new id instead.
- Widgets render inside `AppModWidgetsProvider`; a page outside the `(app)`
  layout gets an empty list from `useModWidgets()`.
- In Customize mode the widget sits under `pointer-events-none`; a widget that
  starts work on mount should still check `editing`.
- Native passes every installed widget, even for modules disabled at runtime.
- `src/web` is imported by the client registry. Server-only code there leaks
  into client chunks.
- `src/admin` must use `@payloadcms/ui` only; lint rejects `@acme/ui` there.
