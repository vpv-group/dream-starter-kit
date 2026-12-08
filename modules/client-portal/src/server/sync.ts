import "server-only";

import type { Json } from "../db/database.types";
import type { PullDeps, PushDeps } from "../sync/engine";
import type {
  Connection,
  ExternalChange,
  ExternalLink,
  LocalRecord,
  OutboxChange,
  SyncContext,
  SyncProvider,
} from "../sync/types";
import { runPull, runPush, toLocalPatch } from "../sync/engine";
import { serviceClient } from "./service";

/**
 * Hub services for sync adapters (docs/SYNC.md). An adapter module
 * (`requires: ["client-portal"]`) implements a SyncProvider and calls these
 * from its own routes:
 *
 *   publicRoutes["POST /cron/push"]  → pushPending(provider, siteUrl)
 *   publicRoutes["POST /webhook"]    → applyExternalChanges(connectionId, changes)
 *   publicRoutes["POST /cron/pull"]  → pullChanges(provider, siteUrl)
 *
 * Writes go through service-role database functions that record links,
 * dedupe events and keep a connection's own writes from echoing back.
 */

async function rows<T>(
  p: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

export async function activeConnections(
  provider: string,
): Promise<Connection[]> {
  return rows<Connection[]>(
    serviceClient()
      .from("mod_client_portal_connections")
      .select("id, provider, label, status, direction, config, cursor")
      .eq("provider", provider)
      .eq("status", "active"),
  );
}

/** The connection's stored secret (encrypted by the adapter itself). */
export async function connectionSecret(
  connectionId: string,
): Promise<string | null> {
  const r = await rows<{ secret_enc: string } | null>(
    serviceClient()
      .from("mod_client_portal_connection_secrets")
      .select("secret_enc")
      .eq("connection_id", connectionId)
      .maybeSingle(),
  );
  return r?.secret_enc ?? null;
}

export async function saveConnectionSecret(
  connectionId: string,
  secretEnc: string,
) {
  await rows(
    serviceClient().from("mod_client_portal_connection_secrets").upsert({
      connection_id: connectionId,
      secret_enc: secretEnc,
      updated_at: new Date().toISOString(),
    }),
  );
}

async function loadRecord(
  kind: OutboxChange["local_kind"],
  id: string,
): Promise<LocalRecord | null> {
  const db = serviceClient();
  if (kind === "case") {
    const c = await rows<Omit<LocalRecord & { kind: "case" }, "kind"> | null>(
      db
        .from("mod_crm_cases")
        .select(
          "id, case_number, subject, description, status, priority, type, labels, account_id, updated_at",
        )
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle(),
    );
    return c ? { kind: "case", ...c } : null;
  }
  if (kind === "case_comment") {
    const c = await rows<Omit<
      LocalRecord & { kind: "case_comment" },
      "kind"
    > | null>(
      db
        .from("mod_crm_case_comments")
        .select("id, case_id, comment_body, is_published, origin, created_at")
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle(),
    );
    return c ? { kind: "case_comment", ...c } : null;
  }
  return null;
}

function pushDeps(connection: Connection, provider: string): PushDeps {
  const db = serviceClient();
  return {
    claim: async () =>
      (
        await rows<OutboxChange[]>(
          db.rpc("mod_client_portal_sync_claim", {
            _provider: provider,
            _limit: 100,
          }),
        )
      ).filter((c) => c.connection_id === connection.id),
    load: loadRecord,
    link: async (kind, id) =>
      rows<ExternalLink | null>(
        db
          .from("mod_client_portal_external_links")
          .select(
            "connection_id, local_kind, local_id, external_id, external_url, external_version, last_synced_at",
          )
          .eq("connection_id", connection.id)
          .eq("local_kind", kind)
          .eq("local_id", id)
          .maybeSingle(),
      ),
    saveLink: async (kind, id, result) => {
      await rows(
        db.rpc("mod_client_portal_sync_link", {
          _connection: connection.id,
          _kind: kind,
          _local_id: id,
          _external_id: result.externalId,
          _external_url: result.externalUrl ?? undefined,
          _version: result.version ?? undefined,
        }),
      );
    },
    complete: async (ids, error) => {
      await rows(
        db.rpc("mod_client_portal_sync_complete", {
          _ids: ids,
          _error: error ?? undefined,
        }),
      );
    },
  };
}

function context(connection: Connection, siteUrl: string): SyncContext {
  return { connection, siteUrl, secret: () => connectionSecret(connection.id) };
}

async function recordRun(
  connectionId: string,
  direction: "push" | "pull",
  started: Date,
  counts: unknown,
  error?: string,
) {
  await serviceClient()
    .from("mod_client_portal_sync_runs")
    .insert({
      connection_id: connectionId,
      direction,
      status: error ? "error" : "success",
      counts: (counts ?? {}) as Json,
      error: error ?? null,
      started_at: started.toISOString(),
      finished_at: new Date().toISOString(),
    });
  await serviceClient()
    .from("mod_client_portal_connections")
    .update(
      error
        ? { last_error: error }
        : { last_error: null, last_synced_at: new Date().toISOString() },
    )
    .eq("id", connectionId);
}

/** Push pending local changes for every active connection of a provider. */
export async function pushPending(provider: SyncProvider, siteUrl: string) {
  const results: Record<string, unknown> = {};
  for (const connection of await activeConnections(provider.slug)) {
    if (connection.direction === "pull") continue;
    const started = new Date();
    try {
      const counts = await runPush(
        provider,
        context(connection, siteUrl),
        pushDeps(connection, provider.slug),
      );
      await recordRun(connection.id, "push", started, counts);
      results[connection.id] = counts;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await recordRun(connection.id, "push", started, {}, msg);
      results[connection.id] = { error: msg };
    }
  }
  return results;
}

/** Apply changes from the external tool (webhook) to one connection. */
export async function applyExternalChanges(
  connectionId: string,
  changes: ExternalChange[],
) {
  const db = serviceClient();
  const connection = await rows<Connection>(
    db
      .from("mod_client_portal_connections")
      .select("id, provider, label, status, direction, config, cursor")
      .eq("id", connectionId)
      .single(),
  );
  const out: { eventKey: string; status: string }[] = [];
  for (const change of changes) {
    const res = await rows<{ status: string }>(
      db.rpc("mod_client_portal_sync_apply", {
        _connection: connectionId,
        _event_key: change.eventKey,
        _kind: change.kind,
        _external_id: change.externalId,
        _patch: toLocalPatch(change, connection.config) as Json,
        _version: change.version ?? undefined,
        _parent_external_id: change.parentExternalId ?? undefined,
      }),
    );
    out.push({ eventKey: change.eventKey, status: res.status });
  }
  return out;
}

/** Pull changes for polling providers. */
export async function pullChanges(provider: SyncProvider, siteUrl: string) {
  const db = serviceClient();
  const results: Record<string, unknown> = {};
  for (const connection of await activeConnections(provider.slug)) {
    if (connection.direction === "push" || !provider.pull) continue;
    const started = new Date();
    const deps: PullDeps = {
      apply: async (change) =>
        (await applyExternalChanges(connection.id, [change]))[0] ?? {
          status: "ignored",
        },
      saveCursor: async (cursor) => {
        await db
          .from("mod_client_portal_connections")
          .update({ cursor: cursor as Json })
          .eq("id", connection.id);
      },
    };
    try {
      const counts = await runPull(
        provider,
        context(connection, siteUrl),
        deps,
      );
      await recordRun(connection.id, "pull", started, counts);
      results[connection.id] = counts;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await recordRun(connection.id, "pull", started, {}, msg);
      results[connection.id] = { error: msg };
    }
  }
  return results;
}
