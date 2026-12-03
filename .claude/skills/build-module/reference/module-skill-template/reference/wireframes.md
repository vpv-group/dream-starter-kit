# {{NAME}}: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text. Widgets are drawn at each size they support
(1x1, 2x1, 2x2; one grid cell is about 20 columns by 6 lines here).

## `/a/{{SLUG}}`: TODO page name

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ TODO Title                                                [ Primary action ] │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Native: TODO screen

```
┌──────────────────────────┐
│ TODO Title               │
├──────────────────────────┤
│                          │
└──────────────────────────┘
```

## Widget: TODO title

1x1

```
┌──────────────────┐
│ TODO             │
│ 3 upcoming       │
│          Open →  │
└──────────────────┘
```
