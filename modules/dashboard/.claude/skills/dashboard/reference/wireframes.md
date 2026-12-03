# Dashboard: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text. Widgets drawn here are examples (the bundled ones plus a
projects widget); each module's skill draws its own widgets at every size it
supports.

## `/a`: Dashboard, desktop (`lg` and up, 4 columns)

The app shell (sidebar, header titled "Dashboard", bell) wraps the page. In
Teams or Both account models the getting-started checklist sits above the
grid (host code, not drawn). Widget sizes shown: Welcome 2x1, Projects 2x2,
the rest 1x1. The grid is dense, so small widgets fill gaps.

```
┌──────────┬───────────────────────────────────────────────────────────────────┐
│ Sidebar  │ ☰ │ Dashboard                                      [bell] [⚙]     │
│          ├───────────────────────────────────────────────────────────────────┤
│ Dashbo.. │                                                   [▦ Customize]   │
│ Reminders│ ┌───────────────────────────────┐ ┌─────────────┐ ┌─────────────┐ │
│ AI Chat  │ │ Welcome                       │ │ Plan        │ │ AI Chat     │ │
│          │ │ This is your home page. Use … │ │ Free        │ │ 3 threads   │ │
│          │ │ [Browse posts]                │ │   [Upgrade] │ │      [Open] │ │
│          │ └───────────────────────────────┘ └─────────────┘ └─────────────┘ │
│          │ ┌───────────────────────────────┐ ┌─────────────┐ ┌─────────────┐ │
│          │ │ My tasks                      │ │ Notific.    │ │ Reminders   │ │
│          │ │ ☐ Send proposal     Tue       │ │ 2 unread    │ │ 1 upcoming  │ │
│          │ │ ☐ Review copy       Wed       │ │      [Open] │ │      [Open] │ │
│          │ │ ☐ Call Ada          Fri       │ └─────────────┘ └─────────────┘ │
│          │ │                       [Open]  │                                 │
│          │ └───────────────────────────────┘                                 │
└──────────┴───────────────────────────────────────────────────────────────────┘
```

## `/a`: Customize mode

Every cell gets a dashed outline, a drag handle (⠿) and a ⋮ menu; widgets
can't be clicked through while arranging.

```
│ Drag widgets to reorder them. Use ⋮ to resize or remove one.               │
│              [+ Add widget] [Reset to default] [Cancel] [✓ Done]           │
│ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐ ┌ ─ ─ ─ ─ ─ ─ ┐                            │
│   Welcome           [⠿] [⋮]     Plan  [⠿][⋮]   ┌──────────────────┐        │
│ │ This is your home page…     │ │ Free        │ │ Size             │        │
│  ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─   ─ ─ ─ ─ ─ ─ ─  │ ○ Small (1×1)    │        │
│                                                 │ ● Wide (2×1)     │        │
│                                                 │ ──────────────── │        │
│                                                 │ Remove           │        │
│                                                 └──────────────────┘        │
```

"Reset to default" shows only when the person has a saved layout. Add widget
opens a sheet on the right:

```
                                  ┌──────────────────────────────────────────┐
                                  │ Add a widget                         [×] │
                                  │ Widgets from the modules on this site.   │
                                  │ ┌──────────────────────────────────────┐ │
                                  │ │ My tasks  (New)                      │ │
                                  │ │ Your open tasks across projects.     │ │
                                  │ │ Wide (2×1) · Large (2×2)             │ │
                                  │ └──────────────────────────────────────┘ │
                                  └──────────────────────────────────────────┘
```

## `/a`: tablet (`sm` to `lg`, 2 columns) and phone (below `sm`)

```
┌──────────────────────────────────────┐   ┌──────────────────────────┐
│ ┌──────────────────────────────────┐ │   │ ┌──────────────────────┐ │
│ │ Welcome (2x1: full row)          │ │   │ │ Welcome              │ │
│ └──────────────────────────────────┘ │   │ └──────────────────────┘ │
│ ┌────────────────┐ ┌───────────────┐ │   │ ┌──────────────────────┐ │
│ │ Plan           │ │ AI Chat       │ │   │ │ Plan                 │ │
│ └────────────────┘ └───────────────┘ │   │ └──────────────────────┘ │
│ ┌──────────────────────────────────┐ │   │ ┌──────────────────────┐ │
│ │ My tasks (2x2: full row, 2 tall) │ │   │ │ My tasks (2 tall)    │ │
│ │                                  │ │   │ │                      │ │
│ └──────────────────────────────────┘ │   │ └──────────────────────┘ │
└──────────────────────────────────────┘   └──────────────────────────┘
```

When the layout has no widgets: a dashed box, "Your dashboard is empty", and
[+ Add widget] (hidden while previewing as a member).

## /admin: Modules → Dashboard (staff default)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Default Dashboard  (Customized)                                          │
│ What members see on /a until they customize their own dashboard. …       │
│ ┌──────────────────────┬──────────────────┬────────────────────────────┐ │
│ │ Widget               │ Size             │ Actions                    │ │
│ ├──────────────────────┼──────────────────┼────────────────────────────┤ │
│ │ Welcome              │ [Wide (2×1)  ▾]  │ [Up] [Down] [Remove]       │ │
│ │ Reminders            │ [Small (1×1) ▾]  │ [Up] [Down] [Remove]       │ │
│ └──────────────────────┴──────────────────┴────────────────────────────┘ │
│ Add a widget:  [+ AI Chat] [+ My tasks]                                  │
│ [Save Default] [Discard Changes] [Use Module Defaults]                   │
└──────────────────────────────────────────────────────────────────────────┘
```

## Native: Home

`src/native/home-screen.tsx`, at `/home`, the first tab by default. The
stack header shows the app name and the bell. The body is a centered
scroll view: the app name large, "Signed in as <email>", then each module's
native widget full width.

```
┌──────────────────────────┐
│ Dream             [bell] │
├──────────────────────────┤
│          Dream           │
│ Signed in as ada@acme.co │
│ ┌──────────────────────┐ │
│ │ Plan                 │ │
│ │ Free                 │ │
│ └──────────────────────┘ │
│ ┌──────────────────────┐ │
│ │ AI Chat              │ │
│ │ 3 threads            │ │
│ └──────────────────────┘ │
│ ┌──────────────────────┐ │
│ │ Notifications        │ │
│ │ 2 unread             │ │
│ └──────────────────────┘ │
│ ┌──────────────────────┐ │
│ │ Reminders            │ │
│ │ 1 upcoming           │ │
│ └──────────────────────┘ │
├──────────────────────────┤
│ Home  Reminders  …  More │ ← tab bar (staff-configured)
└──────────────────────────┘
```

The native billing and chat widgets are drawn from their web titles; check
their own skills for the exact native text.
