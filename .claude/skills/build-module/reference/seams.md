# Which module shows what

`reminders` is the smallest complete module, but it uses few parts. Copy from
the module that already does what you need. Registry modules (marked ®) live
in their own repos (`vpv-group/dream-mod-<slug>`); install one locally with
`pnpm mod add dream:<slug>` to read it under `modules/<slug>`.

| Part                                             | Copy from                                                                                    | Where to look                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Smallest whole module, cron route, `notify()`    | reminders                                                                                    | `src/server/index.ts`, `supabase/migrations/004_schedule.sql`       |
| Signed-in API routes                             | chat, notifications                                                                          | `src/server/index.ts` (`routes`)                                    |
| Public routes: webhooks, cron                    | billing-adapter-stripe, chat                                                                 | `publicRoutes`, `withRateLimit(handler, false)` for signed webhooks |
| Staff-only routes                                | billing (`/admin/*`), feedback ® (`/staff/*`)                                                | check `is_staff` in the handler                                     |
| Payload settings with tabs                       | chat, billing, projects ®                                                                    | `src/payload/settings.ts`                                           |
| Payload collections, versions, admin buttons     | billing (Plans, Coupons)                                                                     | `src/payload/collections`, `src/admin/plan-actions.tsx`             |
| Settings stored in the module's own tables       | crm ®, client-portal ®, projects ®                                                           | `src/admin/index.tsx` (`AdminSettings`)                             |
| Connector panel (connect / test / resync)        | billing-adapter-stripe, projects-adapter-github ®                                            | `src/admin/index.tsx`                                               |
| Adapter that the target calls out to             | billing-adapter-stripe                                                                       | `adapter: { for: "billing", server, web }`                          |
| Adapter that calls into its target               | chat-adapter-slack, chat-adapter-sendblue                                                    | `handleChannelMessage()`; `modules/chat/CHANNELS.md`                |
| Adapter contract a module offers others          | billing (`getModAdapters`), projects ® (`SyncProvider`), feedback ® (`IssueTrackerProvider`) | their `server` / `integrations` entries                             |
| Settings tab on another module                   | billing-adapter-stripe, chat adapters                                                        | `cms.settingsTabFor`, `defineAdapterSettings`                       |
| Connector serving several modules                | slack ® (`dream-con-slack`)                                                                  | `kind: "connector"`, `adapters`, `settingsTabs`, `getModServices`   |
| Replacing an installed module                    | slack ® (replaces chat-adapter-slack)                                                        | `replaces`; docs/MODULES.md → Lifecycle                             |
| Tab on another module's collection               | billing-adapter-stripe (Stripe ids on Plans)                                                 | `defineAdapterCollectionTab`                                        |
| Who may use the module                           | crm ®, client-portal ®, projects ®                                                           | `access.check`, `mod_<slug>_access_ok()`                            |
| Menu-only access rule                            | projects ® 0.2                                                                               | `access.nav`                                                        |
| Grouped web menu, staff/member audiences         | crm ®, client-portal ®                                                                       | `nav.web[].children`, `audience`                                    |
| Pages under other URLs, redirects                | client-portal ® 0.4                                                                          | `routes.base: ""`, `routes.moved`                                   |
| Absolute mounts, public RSC pages, page metadata | billing (`/pricing`, `/checkout`), docs (`/docs`)                                            | `mount`, `area: "public"`, `rsc`, `metadata`                        |
| Embeddable pages                                 | feedback ®                                                                                   | `area: "embed"`, `kit_set_embed_origins`                            |
| Pages never framed                               | none yet                                                                                     | `routes.web[].noFrame`; `modNoFramePaths`, `proxy.ts`               |
| Dynamic routes                                   | chat (`[threadId]`), crm ® (`[object]/[id]`)                                                 | `routes.*[].path`                                                   |
| UI slots                                         | billing (`premium-content`), projects ® fills client-portal's                                | `slots`, `<ModSlot name>`                                           |
| App shell slots (header, banner, sidebar row)    | feedback ® (`app.sidebar`); `app.header`, `app.banner` have no bundled filler yet            | `slots.web`; docs/MODULES.md → Slots                                |
| Host components / host services                  | billing checkout (`auth-flow`, `getHostServices`)                                            | `src/web-server`, `src/web/checkout`                                |
| `ctx.host.mcp`, admin assistant                  | chat                                                                                         | `src/server/assistant.ts`, `admin.assistant`                        |
| `ctx.host.github`                                | feedback ®                                                                                   | issue sync                                                          |
| `ctx.host.workspaces`                            | client-portal ®                                                                              | `staff/client-workspace` route                                      |
| `ctx.host.email`                                 | none yet                                                                                     | `ctx.host.email?.send(...)`; docs/MODULES.md → Host services        |
| MCP tools                                        | billing, feedback ®                                                                          | `src/server/mcp.ts`                                                 |
| Host-called services                             | billing                                                                                      | `services` export; `apps/nextjs/src/lib/mod/billing.ts`             |
| Connections through meetdream.com                | billing-adapter-stripe (Stripe), projects-adapter-github ®                                   | `getConnectorBroker()`                                              |
| Slack through meetdream.com                      | slack ®                                                                                      | `getConnectorBroker()?.slack`                                       |
| /admin Home stats and card, alerts, setup steps  | billing, chat                                                                                | `src/admin-server/index.ts`                                         |
| Triggers on core tables                          | crm ® (`005_signup_sync.sql`)                                                                | `database.triggersOn`                                               |
| Definer caller guards                            | crm ® (`009_definer_guards.sql`), client-portal ®                                            | SQL                                                                 |
| Retention and housekeeping                       | billing (`mod_billing_purge`), crm ®                                                         | `kit_register_retention`, `kit_register_housekeeping`               |
| Notification categories                          | client-portal ® (8), projects ® (4), reminders                                               | `mod_notifications_register_category`                               |
| Anonymous users owning rows                      | feedback ®                                                                                   | `kit_register_anon_data`, `merge_anon`                              |
| Module env vars                                  | crm ®, client-portal ®, projects ®                                                           | `src/env.ts`, `env.hasServer`                                       |
| Module-local DB types                            | crm ®, client-portal ®, projects ®                                                           | `scripts/gen-types.mjs` → `src/db/database.types.ts`                |
| Native packages and config plugin                | projects ®                                                                                   | `app.plugin.js`, `native.plugin`                                    |
| Native-bundle safety test                        | projects ®                                                                                   | `tests/native-imports.test.ts`                                      |
| RLS tests in the module                          | notifications, crm ®, projects ®                                                             | `tests/rls/*.test.ts`                                               |
| `server-only` in unit tests                      | billing                                                                                      | `tests/stubs/server-only.ts` + vitest alias                         |
| Own repo, CI and releases                        | any ® module                                                                                 | `.github/workflows/ci.yml` → kit `module-ci.yml`                    |
