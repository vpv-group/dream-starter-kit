# AGENTS.md

Instructions for AI coding agents (Codex, GitHub Copilot, Cursor, Claude
Code, …) working in this repository.

- Read `CLAUDE.md` first: it is the working agreement for every agent, not
  only Claude. `docs/ARCHITECTURE.md` and `docs/ERD.md` are the source of
  truth.
- Before committing: `pnpm typecheck && pnpm lint && pnpm test`.

## Finishing a Dream update PR

Update PRs come from Meet Dream AI on `dream/*` branches. When one is labeled
`dream-update-conflicts` or its checks fail, follow `docs/UPDATING.md` →
Finishing an update:

1. Apply what's wanted from `.dream-update/conflicts/` (`*.patch` is the kit
   release's change to a file the app kept; `*.app.patch` is the app's own
   edit to a module file that took the release's version). Keep both the
   app's customizations and the release's new behavior.
2. Delete `.dream-update/`.
3. Regenerate instead of hand-editing generated files: `pnpm install`,
   `pnpm mod sync`, `pnpm db:gen-migrations`, `pnpm db:reset`,
   `pnpm db:gen-types`, `pnpm cms:gen-types`, `pnpm cms:gen-importmap`.
4. Reproduce a failing check locally (`gh pr checks`, `gh run view
--log-failed`), fix it, then push to the PR's branch and remove the
   `dream-update-conflicts` label.
5. Never merge the PR while checks are red; kit updates land with a merge
   commit, never a squash.
