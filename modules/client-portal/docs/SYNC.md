# Syncing tickets with other tools

The portal ships the **contract** for two-way sync between its tickets (CRM
cases) and project-management tools: Linear, GitHub Issues, Monday, Notion
and similar. Each tool is an **adapter module**.

> Account and contact sync with HubSpot or Salesforce is the CRM's job: its
> connector modules use the registry's `sfApiName`/`hubspot` mappings and
> the `sf_*`/`hs_*` columns (dream-mod-crm docs/CONNECTORS.md). Cases
> already carry `sf_id`, `hs_object_id` and `hs_pipeline_stage` for them.

## What the portal provides

| Piece             | Where                                                                                                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider registry | `mod_client_portal_providers`. Adapters register with `mod_client_portal_register_provider(...)` from their migration, and unregister in `drop.sql`                                |
| Connections       | `mod_client_portal_connections`: label, status, direction (`push`/`pull`/`both`) and `config`. Tokens live in `_connection_secrets` (service role only; the adapter encrypts them) |
| Change feed       | `mod_client_portal_sync_outbox`, fed by triggers on cases, case comments, threads, messages and quotes, for active connections whose provider handles that kind                    |
| Links             | `mod_client_portal_external_links`: local record ↔ external id, URL and version                                                                                                    |
| Inbound dedupe    | `mod_client_portal_sync_inbound` (per connection and event key)                                                                                                                    |
| Run history       | `mod_client_portal_sync_runs`; shown under `/admin` → Client portal → Integrations                                                                                                 |
| Engine            | `src/sync/engine.ts` (pure, unit-tested): work-item mapping, status categories, scope filters, echo suppression, `runPush`, `runPull`                                              |
| Hub services      | `@acme/mod-client-portal/server`: `pushPending`, `pullChanges`, `applyExternalChanges`, `activeConnections`, `connectionSecret`, `saveConnectionSecret`                            |

### The work item

Cases map to the fields every tracker has:

- title and body;
- **status category**: `todo`, `in_progress`, `done` or `canceled`. CRM
  statuses map through `DEFAULT_STATUS_MAP`, which can be overridden per
  connection with `config.statusMap` and `config.reverseStatusMap`;
- priority (`none`, `low`, `medium`, `high`, `urgent`);
- type and labels;
- a link back to the CRM case.

Comments sync according to `config.comments`:

- `published` (default): only replies the client can see;
- `all`;
- `none`.

Comments that came in from a sync are never sent back out.

Per-connection **scope**: `config.types`, `config.labels`, `config.accountIds`.

### Echoes and conflicts

- **Incoming changes** go through `mod_client_portal_sync_apply`:
  - it runs in one transaction as the connection, so the change isn't queued
    back to it;
  - it is idempotent per event key;
  - it updates only linked cases (status, priority, labels, subject), and
    adds incoming comments as **internal** notes.
- **Outgoing changes** older than the link's last sync are skipped as
  echoes.
- Conflicts are resolved last-writer-wins, per field.

## Writing an adapter

```
modules/client-portal-adapter-linear/
  module.config.ts     requires: ["client-portal"], server: { publicRoutes: true }
  supabase/migrations/001_register.sql
      select public.mod_client_portal_register_provider(
        'linear', 'Linear', 'Sync tickets with Linear issues.',
        array['case','case_comment'], 'IconBrandLinear', '/a/client-portal-adapter-linear');
  supabase/drop.sql
      select public.mod_client_portal_unregister_provider('linear');
  src/provider.ts      export const linear: SyncProvider = { slug: "linear", push, pull? }
  src/server/index.ts
      publicRoutes["POST /cron/push"] → pushPending(linear, siteUrl)    (Bearer CRON_SECRET)
      publicRoutes["POST /webhook"]   → verify signature → applyExternalChanges(connectionId, changes)
      routes["GET /oauth/start"], ["GET /oauth/callback"] → create the connection + saveConnectionSecret
```

`SyncProvider.push` receives one of two things:

- a `WorkItem` (for a case), plus the existing link if there is one;
- a comment, plus the link of its parent issue.

It returns `{ externalId, externalUrl, version }`. The hub records the link
and completes the outbox row. Errors are recorded per change and retried
(up to 10 attempts).

The portal's tests (`tests/sync.test.ts`) run the engine against an
in-memory fake provider. Copy that for an adapter's tests.
