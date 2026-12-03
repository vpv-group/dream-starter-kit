# Docs: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text. The docs pages are public (`area: "public"`), so they
sit in the public site layout, not the app shell. The module has no widgets
and no native screens.

## `/docs`: index

`src/web-server/docs-index-page.tsx` inside `DocsShell`. Sticky top bar,
left sidebar (from `md`), no TOC. One card per published page, labelled with
its category, two columns from `sm`.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [⌕ Search docs…            ⌘K]                                   [✦ Ask AI] │
├────────────────┬─────────────────────────────────────────────────────────────┤
│ GETTING STARTED│ Documentation                                               │
│ ▌Introduction  │ Browse the guides below, search with [⌘K], or ask the AI    │
│  Installation  │ assistant.                                                  │
│                │ ┌──────────────────────────┐ ┌──────────────────────────┐   │
│ GUIDES         │ │ Getting Started          │ │ Getting Started          │   │
│  Modules       │ │ Introduction             │ │ Installation             │   │
│  GitHub Sync   │ └──────────────────────────┘ └──────────────────────────┘   │
│                │ ┌──────────────────────────┐ ┌──────────────────────────┐   │
│                │ │ Guides                   │ │ Guides                   │   │
│                │ │ Modules                  │ │ GitHub Sync              │   │
│                │ └──────────────────────────┘ └──────────────────────────┘   │
└────────────────┴─────────────────────────────────────────────────────────────┘
```

Below `md` the sidebar is hidden and a menu button (`aria-label` "Open
navigation") on the left of the top bar opens it as a left drawer titled
"Documentation". Below `sm` the "Ask AI" label is screen-reader only and the
⌘K hint is hidden.

## `/docs/[slug]`: article with on-this-page

`src/web-server/docs-detail-page.tsx`. Three columns: sidebar (from `md`),
article (about 40rem), "On this page" (from `xl`). The TOC lists the
article's h2 and h3 and highlights the one in view. Prev and next links
follow the sidebar order.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [⌕ Search docs…        ⌘K]                                       [✦ Ask AI] │
├──────────────┬────────────────────────────────────────────┬──────────────────┤
│ GETTING STA..│ Getting Started                            │ ON THIS PAGE     │
│ ▌Introduction│ Introduction        [Copy page][✦ Explain  │ ▌Welcome         │
│  Installation│                                    more]   │    Ask AI        │
│              │ Welcome                                    │                  │
│ GUIDES       │ These developer docs are powered by the    │                  │
│  Modules     │ mod-docs module. Pages can be authored …   │                  │
│  GitHub Sync │   Ask AI                                   │                  │
│              │ Use the Ask AI panel (top bar) to ask …    │                  │
│              │ ────────────────────────────────────────── │                  │
│              │                         Installation ›     │                  │
└──────────────┴────────────────────────────────────────────┴──────────────────┘
```

Selecting more than 12 characters of article text shows a floating
[✦ Explain] button above the selection; it opens Ask AI with
`Explain this in more detail: "<selection>"`. "Explain more" opens it with
`Explain "<title>" (docs page: <slug>) in more detail.`. "Copy page" copies
the article's text and shows a check for 1.5 seconds.

## Search (⌘K)

`src/web/docs-search.tsx`. Opens from the top bar button or ⌘K / Ctrl+K.
Queries `GET /api/mod/docs/search?q=` 150 ms after typing stops; up to 8
results. Picking one goes to `/docs/<slug>`. With no results, the only row
offers Ask AI with the query.

```
            ┌──────────────────────────────────────────────────┐
            │ ⌕ Search documentation…  sync                    │
            ├──────────────────────────────────────────────────┤
            │ GitHub Sync                                      │
            │ Pull a docs folder from a public GitHub repo …   │
            │ Installation                                     │
            │ Clone the kit, install, and run the setup …      │
            └──────────────────────────────────────────────────┘

            No results:
            ┌──────────────────────────────────────────────────┐
            │ ⌕ Search documentation…  how do I deploy         │
            ├──────────────────────────────────────────────────┤
            │ ✦ Ask AI: “how do I deploy”                      │
            └──────────────────────────────────────────────────┘
```

## Ask AI panel

`src/web/ask-ai-panel.tsx`. A right-side sheet over a dimmed page, up to 28rem
wide. One instance, opened by the top bar, "Explain more", the selection
button or the search fallback. Messages stream from `POST /api/mod/docs/ask`
with the current slug.

```
                                    ┌──────────────────────────────────────────┐
                                    │ ✦ Ask AI                             [×] │
                                    ├──────────────────────────────────────────┤
                                    │ Ask anything about the docs — answers    │
                                    │ are grounded in these pages with links   │
                                    │ to the sources.                          │
                                    │ ┌──────────────────────────────────────┐ │
                                    │ │ How do I install the kit?            │ │
                                    │ └──────────────────────────────────────┘ │
                                    │ ┌──────────────────────────────────────┐ │
                                    │ │ How does GitHub doc sync work?       │ │
                                    │ └──────────────────────────────────────┘ │
                                    │ ┌──────────────────────────────────────┐ │
                                    │ │ What is a module?                    │ │
                                    │ └──────────────────────────────────────┘ │
                                    ├──────────────────────────────────────────┤
                                    │ [ Ask a question…               ] [➤]    │
                                    └──────────────────────────────────────────┘
```

During a conversation each message is labelled "You" or "AI", with
"Thinking…" while a reply is pending. The answer ends with
"Sources: <slug>, <slug>". When a request fails with 401 (signed out), the
suggestions and input are replaced by:

```
                                    ├──────────────────────────────────────────┤
                                    │ [   Sign in to ask the AI assistant    ] │
                                    └──────────────────────────────────────────┘
```

The button links to `/sign-in?redirectTo=/docs`.

## Settings: /admin → Modules → Docs

`src/payload/settings.ts`, drawn by the kit's module settings screen with
Payload's own components.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Docs                                                                [ Save ] │
├──────────────────────────────────────────────────────────────────────────────┤
│ GitHub Repo                                  GitHub Branch                   │
│ [ vercel/next.js                          ]  [ main                       ]  │
│ Public repo as owner/name (e.g. vercel/next.js).                             │
│                                                                              │
│ GitHub Path                                                                  │
│ [ docs                                                                    ]  │
│ Folder within the repo to sync (*.md/*.mdx).                                 │
│                                                                              │
│ [✓] Sync now                                                                 │
│     Save with this checked to pull the latest docs from GitHub.              │
│                                                                              │
│ Sync Status (read-only)                                                      │
│ [ Synced 2026-12-03T10:00:00Z: +4 created, 0 updated, 0 unchanged, 0 un… ]  │
│ Result of the last sync.                                                     │
│ Sync Error (read-only)                                                       │
│ [                                                                         ]  │
└──────────────────────────────────────────────────────────────────────────────┘
```

After the save, "Sync now" is unticked again. A failed sync shows "Last sync
failed." with the message under Sync Error.

The pages themselves are edited in /admin → Content → Docs (Payload's list
and edit views; the Source group is read-only).
