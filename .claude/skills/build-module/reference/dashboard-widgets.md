# Dashboard widgets (kit 2.13)

A module can put widgets on two home screens:

- **Members' `/a`** (the dashboard module): a grid each person arranges,
  per workspace. Sizes `1x1`, `2x1` (two columns), `2x2` (two columns, two
  rows). Manifest `dashboard.member`.
- **The `/admin` Home** (Payload's own dashboard): staff rearrange and resize
  it, Payload saves the layout per user. Widths only (`x-small` … `full`), no
  heights. Manifest `dashboard.admin`.

Both are declared in the manifest; `pnpm mod sync` generates the registries.
The dashboard module's skill (`modules/dashboard/.claude/skills/dashboard/`)
covers how `/a` stores and resolves layouts.

## Member widgets (`/a`)

```ts
dashboard: {
  member: [
    {
      id: "upcoming",            // kebab-case, unique in the module
      title: "Upcoming reminders",
      description: "Your next reminders.", // shown in Add widget
      web: "UpcomingWidget",     // export of ./web
      native: "UpcomingWidget",  // export of ./native (Home shows it 1x1)
      sizes: ["1x1", "2x1"],     // what it can lay itself out for
      defaultSize: "1x1",        // defaults to sizes[0]
      audience: "everyone",      // or "staff" | "members"
      default: { order: 30 },    // false = only through Add widget
    },
  ],
},
```

- The layout key is `<slug>:<id>`. Saved layouts store it, so **never rename
  an id**; add a new widget and stop defaulting the old one.
- `default.order` places it in the modules' default layout (lower first). The
  dashboard's own Welcome is 90; the legacy fallback is 100.
- `audience` is UI only: `staff` hides it from members (and from staff
  previewing as a member), `members` hides it from staff.
- A module with `access.check` loses its widgets for people the check denies,
  the same as its menu entries.
- Disabled modules' widgets disappear; saved layouts skip them and get them
  back when the module is turned on again.

The component:

```tsx
"use client";

import type { ModWidgetProps } from "@acme/mod-kit/react";
import { Button } from "@acme/ui/button";
import { DashboardWidgetCard } from "@acme/ui/dashboard-widget";

export function UpcomingWidget({ size, editing }: ModWidgetProps) {
  const { data } = useUpcomingReminders(); // the module's own hook (RLS)
  return (
    <DashboardWidgetCard
      label="Reminders"
      value={`${data?.length ?? 0} upcoming`}
      action={
        <Button asChild size="sm" variant="outline">
          <Link href="/a/reminders">Open</Link>
        </Button>
      }
    >
      {size !== "1x1" ? <UpcomingList items={data} /> : null}
    </DashboardWidgetCard>
  );
}
```

Rules:

- Fill the cell (`DashboardWidgetCard` does) and lay out for each size you
  declare; content scrolls inside the card, it never grows the cell.
- `editing` is true while the person arranges the dashboard. Links can't be
  clicked then; don't start work (timers, auto-play) when it's true.
- `workspaceId` is the workspace `/a` is showing (null: Personal). Use it to
  scope queries the same way your pages do; RLS still decides.
- Fetch your own data under the user's RLS. Never assume another module.
- `./web` must stay client-safe (it's in the client registry).
- A widget that throws shows "<title> couldn't load" in its own cell.

### Legacy `widgets`

`widgets: { web, native }` (kit < 2.13) still works: it becomes one widget,
id `main`, size `1x1`, order 100. It's deprecated (removed in kit 3), and a
manifest can't have both `widgets` and `dashboard.member`.

## Admin widgets (`/admin` Home)

For anything the zero-code `admin.home.stats` / `admin.home.card` data
providers can't draw (a chart, a short list), ship a component:

```ts
admin: { components: true },
dashboard: {
  admin: [
    {
      id: "revenue-trend",
      title: "Revenue Trend",
      component: "RevenueTrendWidget", // key of ./admin `adminComponents`
      width: { default: "medium", min: "small", max: "large" },
      audience: "admin",               // or "staff"
      default: { order: 55 },          // false = only through Add Widget
    },
  ],
},
```

- The Payload widget slug is `<slug>-<id>`; it must not clash with an
  `admin.home.stats` id.
- The kit renders it through `ModComponent`, so add the component to the
  `adminComponents` map exported from `./admin`.
- It's a client component built only from `@payloadcms/ui` and the kit's
  `kit-panel` classes (no `@acme/ui`, no Tailwind; lint enforces it). Get data
  from the module's own staff-checked API routes (`/api/mod/<slug>/admin/*`).
- Default order: the kit's tiles are 10–40, Recent Drafts 50, Latest Comments
  60, module cards 70. Admins get every default widget; other staff get
  `audience: "staff"` ones.

## Validation (`pnpm mod sync`)

Rejected: duplicate ids; a `defaultSize` not in `sizes`; a repeated size; a
member widget with neither `web` nor `native`, or for a platform the module
doesn't enable; both `widgets` and `dashboard.member`; an admin widget
without `admin.components`, whose id clashes with a stat, or whose default
width is outside `min`/`max`.

## Docs

List each widget in the module skill's SKILL.md (Widgets) and draw it at
every declared size in `reference/wireframes.md`. `pnpm mod docs <slug>`
lists them in `facts.generated.md`.
