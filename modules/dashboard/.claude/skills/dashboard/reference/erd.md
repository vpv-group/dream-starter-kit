# Dashboard: data model

Two tables, both in `public`, both RLS. The widget list itself is not stored:
it flows from manifests through `pnpm mod sync` into the generated registries.

```
┌───────────────────────────────┐        ┌───────────────────────────────┐
│ profiles                      │        │ organizations                 │
└──────┬─────────────────┬──────┘        └──────┬─────────────────┬──────┘
       │ user_id         │ updated_by           │ org_id (null =  │ org_id
       │ cascade         │                      │ Personal)       │ (null =
       ▼                 │                      ▼ cascade         │ site)
┌──────────────────────────────────┐   ┌───────────────────────────────┐
│ mod_dashboard_layouts            │   │ mod_dashboard_defaults        │
│ id          uuid pk              │   │ id          uuid pk           │
│ user_id     uuid  = auth.uid()   │   │ org_id      uuid unique (nnd) │
│ org_id      uuid null            │   │ layout      jsonb             │
│ layout      jsonb                │   │ updated_by  uuid null         │
│ updated_at  timestamptz          │   │ updated_at  timestamptz       │
│ unique (user_id, org_id) nnd     │   └───────────────────────────────┘
└──────────────────────────────────┘
nnd = nulls not distinct
```

Layout JSON (both tables; checked: `items` is an array, stored size ≤ 16 KB):

```json
{ "v": 1, "items": [{ "w": "reminders:main", "size": "2x1" }] }
```

Widgets flow from manifests to the page:

```
modules/<slug>/module.config.ts   dashboard.member[]
              │ pnpm mod sync
              ▼
registry.client.generated.ts  modWidgets      (components + metadata)
registry.data.generated.ts    modDashboardCatalog (metadata, accessCheck)
              │
              ▼
AppModWidgetsProvider: drop disabled, access-denied, wrong audience
              │ ModWidgetsProvider
              ▼
DashboardPage → resolveLayout(mine, staff default, widgets)
```

## Who can see what

| Table                    | Read                                 | Write      |
| ------------------------ | ------------------------------------ | ---------- |
| `mod_dashboard_layouts`  | own rows                             | own rows   |
| `mod_dashboard_defaults` | site row: everyone; org row: members | staff only |

Policies: `"mod_dashboard_layouts: own"` (all, `user_id = auth.uid()`) plus a
restrictive no-anonymous policy; defaults read via `private.user_org_ids()`,
writes via `private.is_staff_caller()`.

## Key SQL functions

None of its own.

## Scheduled jobs and housekeeping

None. Rows go with their profile or workspace (on delete cascade).
