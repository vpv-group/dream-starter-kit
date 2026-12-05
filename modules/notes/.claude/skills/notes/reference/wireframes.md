# Notes: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text. Widgets are drawn at each size they support
(1x1, 2x1, 2x2; one grid cell is about 20 columns by 6 lines here).

## `/a/notes` — library (View All Notes)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Notes · Personal                              [New] [Filter] [Sort] [Search] │
│ [List] [Feed] [Timeline] [Calendar] [Gallery] [Table]                     +  │
├─────────────────────────────────────────────────────────────────────────────┤
│ 👋 Welcome to Notes                                                         │
│ 🧭 Product principles                                                       │
│ … fictional sample rows                                                     │
└─────────────────────────────────────────────────────────────────────────────┘
```

## `/a/notes/[id]` — editor

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Notes › 👋 Welcome to Notes                    [Workspace] [Share] [ ⋯ ]    │
├─────────────────────────────────────────────────────────────────────────────┤
│ 👋                                                                          │
│ Welcome to Notes                                                            │
│ Created ……… · Last edited ………                                               │
│ ┌ Plate toolbar ──────────────────────────────────────────────────────────┐ │
│ │ body                                                                    │ │
│ └─────────────────────────────────────────────────────────────────────────┘ │
│ Discussions                                                                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Native: Notes screen

```
┌──────────────────────────┐
│ Notes                    │
├──────────────────────────┤
│ list of notes            │
└──────────────────────────┘
```

## Widget: Notes

1x1

```
┌──────────────────┐
│ Notes            │
│ Open library →   │
└──────────────────┘
```
