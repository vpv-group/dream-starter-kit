# Module catalog

Every module a Dream Starter Kit app can have. **Bundled** modules ship in
`modules/` with the kit. **Registry** modules are paid, listed at
meetdream.com, and installed with `pnpm mod add dream:<slug>` (or from
/admin → Modules); their source is `github.com/vpv-group/dream-mod-<slug>`.
An installed module's own skill (`modules/<slug>/.claude/skills/<slug>/`) has
its full reference.

Check this list before building: extend an existing module, or depend on it,
rather than duplicating it.

## Bundled

| Module                   | What it does                                                                                              | What it offers other modules                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dashboard`              | The member home at `/a` (web) and the Home screen on native; lays out every module's dashboard widgets    | Widget grid (reference/dashboard-widgets.md)                                                                                                          |
| `notifications`          | In-app feed and Expo push; the delivery service for everything else                                       | `notify()` (`./server`), `mod_notifications_emit()` and `mod_notifications_register_category()` (SQL), `NotificationBell`, unread hooks               |
| `reminders`              | Scheduled nudges delivered through notifications                                                          | – (the smallest example)                                                                                                                              |
| `chat`                   | AI assistant with saved threads, knowledge search, paywall; the /admin assistant                          | `handleChannelMessage()`, `linkChannelContact()`, `transcribeAudio()` for channel adapters                                                            |
| `chat-adapter-slack`     | The chat bot answers in Slack                                                                             | –                                                                                                                                                     |
| `chat-adapter-sendblue`  | The chat bot answers over iMessage/SMS                                                                    | –                                                                                                                                                     |
| `billing`                | Plans, coupons, subscriptions, entitlements, `/pricing`, `/checkout`, `/billing`, billing tags, MCP tools | `usePremium()`, `getViewerEntitlement`, the `premium-content` slot, payment-provider adapter contract, `recordSubscription()` and other core services |
| `billing-adapter-stripe` | Stripe checkout, portal, webhook, catalog sync; "Connect with Stripe"                                     | –                                                                                                                                                     |
| `docs`                   | Public developer docs at `/docs` with GitHub sync and Ask AI                                              | –                                                                                                                                                     |

## Dream registry

| Module                    | What it does                                                                                                                 | Requires           | What it offers other modules                                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crm`                     | Salesforce/HubSpot-style CRM: accounts, contacts, leads, opportunities, cases, activities, pipelines, custom fields, imports | notifications      | `mod_crm_customer_identity()`, `mod_crm_register_record_link()`, `mod_crm_register_connector()`, admin UI kit `@acme/mod-crm/admin-ui`, `useLookupSearch` |
| `client-portal`           | The client side of the CRM: tickets (CRM cases), messages, request forms, quotes, reply by email                             | crm, notifications | `SyncProvider` contract for ticket sync; slots `client-portal.projects`, `client-portal.overview-projects`                                                |
| `projects`                | Issue tracking: boards, lists, tables, task drawer, tags, custom fields, saved views                                         | notifications      | `SyncProvider` contract and sync helpers (`@acme/mod-projects/server`); fills the client-portal slots                                                     |
| `projects-adapter-github` | Two-way sync between Projects and GitHub issues                                                                              | projects           | –                                                                                                                                                         |
| `feedback`                | Feedback boards with voting, roadmap, changelog, ideas, AI autopilot, insights, digest, embeds, 24 MCP tools                 | notifications      | Issue-tracker adapter kit `@acme/mod-feedback/integrations`; `POST /ingest`                                                                               |
| `intercom`                | Intercom Messenger in the native app with signed identity                                                                    | –                  | `IntercomBridge`, `openMessenger()`, `useIntercomReady()` (`./native`)                                                                                    |
| `notes`                   | Notion-like notes: Plate editor, folders, templates, sharing, public links, Ask AI, suggest/translate, version history, MCP  | notifications      | Fills `client-portal.notes` / `overview-notes` slots; `notes_*` MCP tools                                                                                 |
| `draw`                    | Whiteboards: own canvas engine, multiplayer, comments, sharing, public links, versions, Claude Design import, MCP            | notifications      | Fills `client-portal.draw` / `overview-draw` slots; `mod_draw_lock_mode()`; `draw_*` MCP tools                                                            |

Planned, not built yet: CRM Salesforce, HubSpot and Google sync; client-portal
sync providers; feedback issue-tracker adapters (Jira, Linear, Asana).
