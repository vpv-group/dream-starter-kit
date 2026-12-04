# Reminders: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text. Widgets have no sizes today; each takes one cell of
the dashboard grid (about 20 columns by 6 lines here).

## `/a/reminders`: schedule and list (web)

`src/web/reminders-page.tsx`, inside the app shell (header title
"Reminders" from the menu). One column, max width 2xl. "When" is a
`datetime-local` input, converted to ISO on submit, followed by optional
"What for?" and "Note" inputs. Submitting shows the toast "Reminder scheduled"
and resets the form. Each row shows the title (if any), the local date and
time and a status label (Scheduled, Sending, Sent, Canceled, Failed to
send); pending rows have a Cancel button. All reminders are listed, oldest due first.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ☰ │ Reminders                                            [bell] [⚙]          │
├──────────────────────────────────────────────────────────────────────────────┤
│            When                                                              │
│            [ mm/dd/yyyy, --:-- --                          ]                 │
│            Pick a date and time            ← validation error                │
│            What for? (optional)                                              │
│            [                                               ]                 │
│            Note (optional)                                                   │
│            [                                               ]                 │
│            [            Schedule reminder                  ]                 │
│                                                                              │
│            ┌──────────────────────────────────────────────────┐              │
│            │ 12/4/2026, 9:00:00 AM · Scheduled [Cancel][Delete] │              │
│            └──────────────────────────────────────────────────┘              │
│            ┌──────────────────────────────────────────────────┐              │
│            │ 12/2/2026, 5:30:00 PM · Sent             [Delete] │              │
│            └──────────────────────────────────────────────────┘              │
└──────────────────────────────────────────────────────────────────────────────┘
```

States: "Loading…" while fetching; "No reminders scheduled." when empty.
While saving, the button reads "Scheduling…" and is disabled.

## Native: Reminders screen

`src/native/reminders-screen.tsx`, at `/a/reminders`. Two quick buttons
schedule a `push` reminder one hour or 24 hours from now. Errors show an
alert titled "Error".

```
┌──────────────────────────┐
│ Reminders         [bell] │
├──────────────────────────┤
│ Schedule a push reminder:│
│ [In 1 hour] [Tomorrow]   │
│ 12/4/2026, 9:00:00 AM ·  │
│ push · pending  [Delete] │
│──────────────────────────│
│ 12/2/2026, 5:30:00 PM ·  │
│ push · sent     [Delete] │
│──────────────────────────│
└──────────────────────────┘
```

Empty: "Loading…" or "No reminders."

## Widget: Reminders

Web (`src/web/reminders-widget.tsx`), one grid cell on `/a`. Counts rows
with status `pending`.

```
┌──────────────────────┐
│ Reminders            │
│ 2 upcoming    [Open] │
│                      │
└──────────────────────┘
```

"—" while loading, "Nothing scheduled" at zero. "Open" links to
`/a/reminders`.

Native (`src/native/reminders-widget.tsx`), full width on Home; the whole
card is pressable and opens `/a/reminders`.

```
┌──────────────────────────┐
│ Reminders                │
│ 2 upcoming               │
└──────────────────────────┘
```
