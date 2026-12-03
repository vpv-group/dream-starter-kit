# Docs: data model

No Supabase tables. Content is one Payload collection, `mod-docs-pages`, in
the `cms` schema, governed by Payload access rules (not RLS). Settings live in
the module settings global (Modules → Docs).

```
┌──────────────────────────────┐        ┌──────────────────────────────────┐
│ GitHub repo (public)         │  sync  │ mod-docs-pages (Payload, cms)    │
│ <githubPath>/**/*.md(x)      ├───────►│ title, slug (unique)             │
│ tree: path, sha              │        │ excerpt, body (Lexical)          │
└──────────────────────────────┘        │ category, order                  │
                                        │ source: manual | github          │
┌──────────────────────────────┐ reads  │ sourcePath, sourceSha            │
│ Module settings: Docs        ├───────►│ _status: draft | published       │
│ githubRepo, githubBranch,    │        │ versions (max 25 per doc)        │
│ githubPath, syncNow,         │        └──────────────────────────────────┘
│ syncStatus, syncError        │◄── sync result written back
└──────────────────────────────┘
```

## Fields

| Field        | Type                    | Notes                                                         |
| ------------ | ----------------------- | ------------------------------------------------------------- |
| `title`      | text, required, indexed | Used as the admin title; sidebar and card label               |
| `slug`       | text, required, unique  | Derived from `title` when blank, slugified on save; sidebar   |
| `excerpt`    | textarea                | Search result line and (intended) meta description            |
| `body`       | richText (Lexical)      | Rendered by `RichText`, links to other docs as `/docs/{slug}` |
| `category`   | text                    | Sidebar group; blank goes under "Docs"                        |
| `order`      | number, default 0       | Sort within a category                                        |
| `source`     | select, read-only       | `manual` (default) or `github`                                |
| `sourcePath` | text, read-only         | Repo-relative path of the synced file                         |
| `sourceSha`  | text, read-only         | Git blob SHA; equal SHA means skip                            |
| `_status`    | Payload drafts          | Public pages show `published` only                            |

Sidebar groups appear in the order their first page appears when sorted by
`order` across all pages.

## GitHub sync mapping

`syncDocsFromGitHub` (`src/server/sync.ts`) for each blob under
`<githubPath>/` ending in `.md` or `.mdx`:

| Page field   | From                                                                           |
| ------------ | ------------------------------------------------------------------------------ |
| `title`      | front matter `title`, else the first `# Heading`, else the slugified file name |
| `slug`       | front matter `slug`, else the file name without extension, slugified           |
| `excerpt`    | front matter `description`                                                     |
| `category`   | front matter `category`                                                        |
| `order`      | front matter `order` (number), else 0                                          |
| `body`       | the Markdown after front matter, via `convertMarkdownToLexical`                |
| `source`     | `github`                                                                       |
| `sourcePath` | the file's repo path (the match key)                                           |
| `sourceSha`  | the blob SHA                                                                   |
| `_status`    | `published`                                                                    |

Then every `source: github` page whose `sourcePath` wasn't seen is set to
`_status: draft` (at most 1000 pages checked). A file whose raw fetch fails is
skipped but counted as seen, so it isn't unpublished. The first `# Heading`
stays in the body, so it shows twice: once as the page title and once in the
article.

## Who can see what

| Collection       | Read                                 | Write      | Access                                  |
| ---------------- | ------------------------------------ | ---------- | --------------------------------------- |
| `mod-docs-pages` | everyone (published), staff (drafts) | staff only | `publishedOrStaff`, `isStaff` (Payload) |
| Docs settings    | staff                                | staff      | Module settings global                  |

The RSC pages and API routes use the Local API, which skips these access
rules unless told otherwise. They filter on `_status` themselves (see Known
gaps in SKILL.md for the one that doesn't).

## Key SQL functions

| Function | Called by | What it does | Caller check |
| -------- | --------- | ------------ | ------------ |
| None     | —         | —            | —            |

## Scheduled jobs and housekeeping

None. The sync runs only when staff save settings with "Sync now", or call
`POST /api/mod/docs/sync`. Payload keeps up to 25 versions per page.
