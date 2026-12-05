---
name: mod-notes
description: Work on the Notes module (modules/notes). Use when changing Notion-like notes, Plate editors, folders, templates, workspace sharing, public links, MCP tools (notes_*), notifications, or client-portal slots.
---

# Notes (`notes`)

Personal and workspace documents with a Plate editor. Sharing is bounded by a
**notes workspace** (personal, site-wide, or per kit organization). Staff set
the mode under **Modules → Notes**; Client Portal can lock Notes to companies
when Projects does.

Reference files (read the one you need):

- `reference/facts.generated.md`: pages, routes, tables, MCP tools — from
  `pnpm mod docs notes` (never edit by hand).
- `reference/erd.md`: tables, RLS, workspace helpers.
- `reference/wireframes.md`: pages and widgets.
- `reference/extending.md`: recipes and traps.

## Files

| Path                      | What's there                                    |
| ------------------------- | ----------------------------------------------- |
| `module.config.ts`        | Manifest (`server.mcp: true`)                   |
| `src/index.ts`            | Validators and hooks                            |
| `src/web/`                | Plate editor, library, templates                |
| `src/web/plate/`          | Vendored `@plate/editor-ai` (see `UPDATING.md`) |
| `src/web/plate/adapters/` | Kit-only wiring (AI paths, `@acme/ui`)          |
| `src/native/`             | Notes screen + widget                           |
| `src/server/`             | API routes, `mcp.ts`, AI adapters               |
| `src/payload/`            | Modules → Notes settings                        |
| `supabase/migrations/`    | Schema (append-only)                            |

## Rules that must hold

- Every row has `workspace_id`; RLS uses `mod_notes_my_workspace_ids()` and
  `mod_notes_access_ok()` at the app gate.
- Anonymous Turnstile sessions cannot read or write notes tables.
- **Private** notes: author + staff; **workspace** visibility: all members of
  the workspace.
- Public **view-only** links live in `mod_notes_share_links` (hashed token);
  staff can disable link creation via **Allow public share links**.
- Partners (MCP) only see their company's workspace when `mcp.authorize` returns
  a grant.

## URLs and menus

- Web: `/a/notes`, `/a/notes/new`, `/a/notes/[id]`, templates, public
  `/notes/share/[token]`.
- Native: `/a/notes` tab.
- Client Portal slots: `client-portal.notes`, `client-portal.overview-notes`.

## Notifications

Categories (register in notifications module when wiring producers):

| Category                | When                          | Recipients (typical)                                   |
| ----------------------- | ----------------------------- | ------------------------------------------------------ |
| `notes.comment.created` | Comment added on a note       | Workspace members − commenter (`notify-recipients.ts`) |
| `notes.shared`          | New public share link created | Workspace members − sharer                             |

Persisted comments live in `mod_notes_discussions` and `mod_notes_comments`
(DB triggers emit `notes.comment.created`). Plate UI sync from editor state is
still incomplete.

## Settings

**Modules → Notes** (Payload `notes-settings`):

- Default editor style (playground / editor-ai / basic).
- Allow public share links (checkbox).

## AI (Vercel AI SDK / Gateway)

Editor AI and Copilot use the **same kit path as Chat**: `gateway.languageModel`
from the `ai` package, slugs from `@acme/config` (`DEFAULT_AI_MODEL`,
`CHAT_MODELS`, `ROUTING_AI_MODEL`). Handlers live in
`src/server/ai-adapters/` and mount at authed
`POST /api/mod/notes/ai/command` and `…/ai/copilot`. Client adapters under
`src/web/plate/adapters/` point the Plate kits at those routes and never send
browser API keys. Synced Plate demo routes under `src/server/ai/` are not
mounted.

## Connectors

None.

## Widgets

Dashboard **Notes** widget (web + native): recent notes in the active workspace.

## MCP (`notes_*`)

Exported from `src/server/mcp.ts` with `partners: true` and `authorize` that
scopes partners to their company workspace. Tools use `ctx.asCaller()` (mark
`asCaller: true`) so Supabase RLS matches the app. Reads module settings via
`ctx.payload` for share-link policy.

## What it offers other modules

- Slots for Client Portal.
- SQL helpers: `mod_notes_ensure_workspace`, `mod_notes_effective_mode`, locks.

## Common tasks

- **New column / table:** migration → validators/hooks → `pnpm mod sync` →
  `db:reset` → `db:gen-types` → `mod docs notes`.
- **New MCP tool:** `src/server/mcp.ts` (`notes_` prefix), unit-test pure helpers.
- **Share link behavior:** `use-share.ts` (web) and `notes_share` MCP tool.

## Verify

```bash
pnpm mod sync && pnpm mod docs notes
pnpm typecheck && pnpm lint && pnpm test
pnpm test:rls     # after schema or RLS changes
```

## Known gaps

- Editor discussion plugin still uses demo data; sync to `discussions` jsonb is
  not complete in the UI.
- Notification producers for comment/share are documented; wire routes or hooks
  when enabling push/in-app delivery.
