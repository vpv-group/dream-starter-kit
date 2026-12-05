# Updating Plate UI (`@plate/editor-ai`)

Vendored files under `components/`, `hooks/`, `lib/`, and `blocks/` come from
the Plate shadcn registry. **Do not put kit-specific logic in those folders.**

Kit wiring lives only in:

| Path                        | Role                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `adapters/`                 | Notes AI/Copilot API paths, EditorKit composition, Settings (no client keys), UI restore                                        |
| `../notes-editor.tsx`       | Production editor adapter (value/onChange, style, Settings)                                                                     |
| `../../server/ai-adapters/` | Kit Vercel AI SDK (`gateway.languageModel` + `DEFAULT_AI_MODEL` / `CHAT_MODELS`); production handlers for `/api/mod/notes/ai/*` |

Synced `src/server/ai/{command,copilot}/route.ts` files are Plate demos that
expect a browser API key — **not mounted**. The module serves
`ai-adapters/{command,copilot}.ts` instead.

## Sync from upstream

From the repo root:

```bash
pnpm --filter @acme/mod-notes plate:sync
```

`scripts/plate-sync.mjs` (no interactive Next scaffold):

1. Fetches `https://platejs.org/r/editor-ai.json` (+ registry deps, `ai-api`)
   and writes files into this vendor tree / `src/server/ai`.
2. Rewrites `@/registry/…` and `@/lib/utils` imports to relative paths.
3. Runs `adapters/restore-kit-ui.sh` — thin `@acme/ui` re-exports for shared
   primitives (Button, Dialog, …) plus `lib/utils.ts` → `cn`, so light/dark
   themes stay the kit's.

You can also run the official CLI from `apps/nextjs` (which has the `@plate`
registry) for dry-runs: `pnpm dlx shadcn@latest add @plate/editor-ai --dry-run`.
Prefer `plate:sync` for applying files into the module.

Optional per-file merges: `pnpm dlx skills add sync-plate-ui`, then sync from
https://platejs.org/registry/changelog/index.json.

## Playground parity ([Potion](https://potion.platejs.org/playground))

`NotesEditorKit` includes the playground surface: AI, Copilot, Callout,
Equation (Math), Media/Upload, Slash menu, Block menu, Floating + Fixed
toolbars, TOC, Comments/Suggestions, DnD, Emoji, Settings dialog.
Page chrome (Add icon / Add cover) belongs on the note page adapter, not in
the Plate vendor tree.
