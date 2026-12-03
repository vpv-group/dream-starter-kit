# {{NAME}}: data model

TODO: draw the tables and their relations. Use box-drawing characters, keep
lines within 80 columns, and show foreign keys as arrows. Columns are listed
in facts.generated.md; show only the ones that explain a relation here.

```
┌──────────────┐        ┌─────────────────────┐
│ profiles     │◄───────┤ mod_{{SNAKE}}_items  │
│ (core)       │ user_id│ id, user_id, …      │
└──────────────┘        └─────────────────────┘
```

## Who can see what

| Table                 | Read  | Write | Policy / function |
| --------------------- | ----- | ----- | ----------------- |
| `mod_{{SNAKE}}_items` | owner | owner | `"… own"` (RLS)   |

## Key SQL functions

| Function | Called by | What it does | Caller check |
| -------- | --------- | ------------ | ------------ |

## Scheduled jobs and housekeeping

TODO: or "None."
