/**
 * The sync engine (pure; unit-tested with a fake provider). The hub
 * services in ./server wire it to the database; adapters supply the
 * SyncProvider.
 */
import type {
  ConnectionConfig,
  ExternalChange,
  ExternalLink,
  LocalRecord,
  OutboxChange,
  PushResult,
  StatusCategory,
  SyncContext,
  SyncProvider,
  WorkItem,
  WorkPriority,
} from "./types";

export const DEFAULT_STATUS_MAP: Record<string, StatusCategory> = {
  New: "todo",
  Working: "in_progress",
  "Waiting on Customer": "in_progress",
  Escalated: "in_progress",
  Closed: "done",
};

export const DEFAULT_REVERSE_STATUS: Record<StatusCategory, string> = {
  todo: "New",
  in_progress: "Working",
  done: "Closed",
  canceled: "Closed",
};

const PRIORITY_OUT: Record<string, WorkPriority> = {
  High: "high",
  Medium: "medium",
  Low: "low",
};
const PRIORITY_IN: Record<WorkPriority, string | null> = {
  urgent: "High",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: null,
};

export function statusCategory(
  status: string,
  config: ConnectionConfig = {},
): StatusCategory {
  return (
    config.statusMap?.[status] ??
    DEFAULT_STATUS_MAP[status] ??
    (/closed|done|resolved/i.test(status) ? "done" : "in_progress")
  );
}

export function localStatus(
  category: StatusCategory,
  config: ConnectionConfig = {},
): string {
  return (
    config.reverseStatusMap?.[category] ?? DEFAULT_REVERSE_STATUS[category]
  );
}

export function toWorkItem(
  c: LocalRecord & { kind: "case" },
  config: ConnectionConfig = {},
  siteUrl = "",
): WorkItem {
  return {
    title: c.subject?.trim() ? c.subject : `Case ${c.case_number}`,
    bodyMarkdown: [
      c.description ?? "",
      `\n\n---\nCRM case #${c.case_number.replace(/^0+(?=\d)/, "")}`,
    ]
      .join("")
      .trim(),
    statusCategory: statusCategory(c.status, config),
    status: c.status,
    priority: (c.priority ? PRIORITY_OUT[c.priority] : undefined) ?? "none",
    type: c.type,
    labels: [...c.labels],
    url: `${siteUrl.replace(/\/$/, "")}/a/crm/cases/${c.id}`,
    caseNumber: c.case_number,
  };
}

/** The CRM patch for an external change (status category → CRM status, …). */
export function toLocalPatch(
  change: ExternalChange,
  config: ConnectionConfig = {},
): Record<string, unknown> {
  const p = change.patch;
  const out: Record<string, unknown> = {};
  if (p.statusCategory) out.status = localStatus(p.statusCategory, config);
  if (p.priority) out.priority = PRIORITY_IN[p.priority];
  if (p.labels) out.labels = p.labels;
  if (p.title) out.subject = p.title;
  if (p.body !== undefined) out.body = p.body;
  return out;
}

/** Does this record belong to this connection (kinds, types, labels, accounts)? */
export function inScope(
  record: LocalRecord,
  parentCase: (LocalRecord & { kind: "case" }) | null,
  config: ConnectionConfig = {},
): boolean {
  const kinds = config.kinds ?? ["case", "case_comment"];
  if (!kinds.includes(record.kind)) return false;
  const c = record.kind === "case" ? record : parentCase;
  if (!c) return false;
  if (config.types?.length && !(c.type && config.types.includes(c.type)))
    return false;
  if (
    config.labels?.length &&
    !c.labels.some((l) => config.labels?.includes(l))
  )
    return false;
  if (
    config.accountIds?.length &&
    !(c.account_id && config.accountIds.includes(c.account_id))
  )
    return false;
  if (record.kind === "case_comment") {
    const mode = config.comments ?? "published";
    if (mode === "none") return false;
    if (mode === "published" && !record.is_published) return false;
    // Comments that came from this kind of sync aren't sent back out.
    if (record.origin === "sync") return false;
  }
  return true;
}

/** An outbox row older than the link's last sync is an echo of our own write. */
export function isEcho(
  change: OutboxChange,
  link: ExternalLink | null,
): boolean {
  return (
    !!link &&
    new Date(change.changed_at).getTime() <=
      new Date(link.last_synced_at).getTime()
  );
}

/** What the push loop needs from the database (the hub implements it). */
export interface PushDeps {
  claim: () => Promise<OutboxChange[]>;
  load: (
    kind: OutboxChange["local_kind"],
    id: string,
  ) => Promise<LocalRecord | null>;
  link: (
    kind: OutboxChange["local_kind"],
    id: string,
  ) => Promise<ExternalLink | null>;
  saveLink: (
    kind: OutboxChange["local_kind"],
    id: string,
    result: PushResult,
  ) => Promise<void>;
  complete: (ids: number[], error?: string) => Promise<void>;
}

export interface PushCounts {
  pushed: number;
  skipped: number;
  failed: number;
}

/** Push every claimed change through the provider. Never throws per item. */
export async function runPush(
  provider: SyncProvider,
  ctx: SyncContext,
  deps: PushDeps,
): Promise<PushCounts> {
  const counts: PushCounts = { pushed: 0, skipped: 0, failed: 0 };
  const config = ctx.connection.config;
  for (const change of await deps.claim()) {
    if (change.connection_id !== ctx.connection.id) continue;
    try {
      if (
        change.op === "delete" ||
        !["case", "case_comment"].includes(change.local_kind)
      ) {
        await deps.complete([change.id]);
        counts.skipped += 1;
        continue;
      }
      const record = await deps.load(change.local_kind, change.local_id);
      const parent =
        record?.kind === "case_comment"
          ? ((await deps.load("case", record.case_id)) as
              (LocalRecord & { kind: "case" }) | null)
          : null;
      const link = await deps.link(change.local_kind, change.local_id);
      if (!record || !inScope(record, parent, config) || isEcho(change, link)) {
        await deps.complete([change.id]);
        counts.skipped += 1;
        continue;
      }
      const result =
        record.kind === "case"
          ? await provider.push(
              {
                kind: "case",
                workItem: toWorkItem(record, config, ctx.siteUrl),
                record,
              },
              link,
              ctx,
            )
          : await provider.push(
              {
                kind: "case_comment",
                comment: {
                  body: record.comment_body,
                  published: record.is_published,
                  createdAt: record.created_at,
                },
                record,
                parentLink: parent ? await deps.link("case", parent.id) : null,
              },
              link,
              ctx,
            );
      if (result) {
        await deps.saveLink(change.local_kind, change.local_id, result);
        counts.pushed += 1;
      } else counts.skipped += 1;
      await deps.complete([change.id]);
    } catch (e) {
      counts.failed += 1;
      await deps.complete(
        [change.id],
        e instanceof Error ? e.message : String(e),
      );
    }
  }
  return counts;
}

/** What the pull loop needs (the hub implements it with sync_apply). */
export interface PullDeps {
  apply: (
    change: ExternalChange,
    patch: Record<string, unknown>,
  ) => Promise<{ status: string }>;
  saveCursor: (cursor: unknown) => Promise<void>;
}

export async function runPull(
  provider: SyncProvider,
  ctx: SyncContext,
  deps: PullDeps,
): Promise<Record<string, number>> {
  if (!provider.pull) return {};
  const { changes, cursor } = await provider.pull(ctx.connection.cursor, ctx);
  const counts: Record<string, number> = {};
  for (const change of changes) {
    const res = await deps.apply(
      change,
      toLocalPatch(change, ctx.connection.config),
    );
    counts[res.status] = (counts[res.status] ?? 0) + 1;
  }
  await deps.saveCursor(cursor);
  return counts;
}
