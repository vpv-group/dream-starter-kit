# dream-starter-kit

Start a new app from the [Dream Starter Kit](https://github.com/vpv-group/dream-starter-kit):
a Next.js web app and an Expo mobile app on one Supabase backend.

```bash
npx dream-starter-kit my-app
cd my-app && pnpm dev:next
```

Leave out `my-app` and it asks what to call the app (press Enter for `my-app`).

It clones the kit's newest release **with its git history** and keeps the kit as
the `upstream` remote, so kit updates are ordinary merges from day one. Then it
runs `pnpm dev:setup`: Docker, a local Supabase, `.env`, and a dev admin you can
sign in with right away.

| Option                        | What it does                                                |
| ----------------------------- | ----------------------------------------------------------- |
| `--name "My App"`             | Display and package name (default: from the directory)      |
| `--modules crm,client-portal` | Install these Dream catalog modules after setup             |
| `--github`                    | Create a private GitHub repository with `gh` and push to it |
| `--no-setup`                  | Skip `pnpm dev:setup` (no Docker needed)                    |
| `--tag v2.4.0`                | Start from a specific kit release                           |
| `--kit <git url>`             | Start from a fork of the kit                                |

Needs Node 22+, git and pnpm; Docker for the local stack.

## Open product decision (#273)

Whether to ship a `--web-only` (v0) mode that scaffolds a flat Next.js app
at the repo root, plus an `add-mobile` command that later expands it into the
full Turborepo monorepo. This would be a large CLI + layout reshape.

Options for @vincentpv2:

1. **Ship `--web-only` + `add-mobile`** as proposed in #273
2. **Document a v0 workflow** that starts from the full monorepo (no flat mode)
3. **Defer** until there is a concrete v0 export path we can test against
