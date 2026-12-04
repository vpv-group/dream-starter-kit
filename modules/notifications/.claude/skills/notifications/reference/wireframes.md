# Notifications: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text. Widgets have no sizes today; each takes one cell of
the dashboard grid (about 20 columns by 6 lines here).

## `/a/notifications`: the feed (web)

`src/web/notifications-page.tsx`. Inside the app shell. The page has no
heading of its own; the shell header reads "Notifications" (a fallback title
in `site-header.tsx`). Newest 50 rows, then a "Load more" button for the
next 50 (`useNotificationFeed`). Unread cards have a tinted border and a
"Mark read" button. The title is a link when the row has a safe `url`;
clicking it marks the row read and navigates. When `title` is empty, the
category key (`type`) is shown instead.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ☰ │ Dashboard                                            [bell 3] [⚙]        │
├──────────────────────────────────────────────────────────────────────────────┤
│            ┌────────────────────────────────────────────────────┐            │
│            ┃ New reply on your ticket                [Mark read]┃ ← unread   │
│            ┃ Ada: Thanks, we're on it.                          ┃            │
│            └────────────────────────────────────────────────────┘            │
│            ┌────────────────────────────────────────────────────┐            │
│            │ Reminder                                [Mark read]│            │
│            │ You have a reminder due.                           │            │
│            └────────────────────────────────────────────────────┘            │
│            ┌────────────────────────────────────────────────────┐            │
│            │ Welcome to the app                                 │ ← read     │
│            └────────────────────────────────────────────────────┘            │
└──────────────────────────────────────────────────────────────────────────────┘
```

States: "Loading…" while fetching; "No notifications yet." when empty.

## Header bell (web)

`src/web/notification-bell.tsx`, rendered by
`apps/nextjs/src/components/site-header.tsx` when `hasModule("notifications")`.
The badge shows the unread total (from `mod_notifications_unread_count`), or
"9+" above nine. The dropdown lists the newest 6. Clicking an item marks it
read and does a full navigation to its `url`.

```
                                        [bell 3]  [⚙]
                ┌──────────────────────────────────────┐
                │ Notifications              3 unread  │
                ├──────────────────────────────────────┤
                │ New reply on your ticket   (bold)    │
                │ Ada: Thanks, we're on it.            │
                │ Reminder                   (bold)    │
                │ You have a reminder due.             │
                │ Welcome to the app                   │
                ├──────────────────────────────────────┤
                │ View all                             │ → /a/notifications
                └──────────────────────────────────────┘
```

Empty: the list area shows "No notifications".

## Native: Notifications screen

`src/native/notifications-screen.tsx`, at `/a/notifications` (a tab, and the
target of the header bell in `apps/expo/src/nav/header-bell.tsx`). "Enable
push" asks for permission and registers this device's token; it alerts "Push
enabled" or "Push unavailable". "Send test" calls `POST
/api/mod/notifications/push-test` and alerts "Sent to N device(s)" or the
error. Tapping a row marks it read and opens its `url` (app paths in the
router, `https` links in the browser).

```
┌──────────────────────────┐
│ Notifications     [bell] │
├──────────────────────────┤
│ [Enable push] [Send test]│
│ New reply on your ticket │ ← unread: medium weight
│ Ada: Thanks, we're on it.│
│──────────────────────────│
│ Reminder                 │
│ You have a reminder due. │
│──────────────────────────│
│ Welcome to the app       │ ← read: muted
│──────────────────────────│
│                          │
└──────────────────────────┘
```

Empty: "Loading…" or "No notifications yet."

## Widget: Notifications

Web (`src/web/notifications-widget.tsx`), one grid cell on `/a`:

```
┌──────────────────────┐
│ Notifications        │
│ 3 unread      [Open] │
│                      │
└──────────────────────┘
```

With nothing unread the title reads "All caught up". "Open" links to
`/a/notifications`.

Native (`src/native/notifications-widget.tsx`), full width on Home; the whole
card is pressable and opens `/a/notifications`. Importing it also starts the
push-tap listener.

```
┌──────────────────────────┐
│ Notifications            │
│ 3 unread                 │
└──────────────────────────┘
```
