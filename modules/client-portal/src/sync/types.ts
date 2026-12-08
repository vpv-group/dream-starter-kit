/**
 * The sync provider contract (pure types). Adapter modules —
 * client-portal-adapter-linear, -github, -monday, -notion, … — implement
 * SyncProvider and run it through the hub services exported by
 * `@acme/mod-client-portal/server` (docs/SYNC.md).
 *
 * Work items are the portal's CRM cases seen the way issue trackers see
 * them (title, body, status category, priority, type, labels).
 */

export type LocalKind =
  "case" | "case_comment" | "thread" | "message" | "quote";

/** The four states every tracker can express. */
export type StatusCategory = "todo" | "in_progress" | "done" | "canceled";

export type WorkPriority = "none" | "low" | "medium" | "high" | "urgent";

export interface WorkItem {
  title: string;
  bodyMarkdown: string;
  statusCategory: StatusCategory;
  /** The CRM status value, for providers with matching custom states. */
  status: string;
  priority: WorkPriority;
  type: string | null;
  labels: string[];
  /** Staff link back to the case in the CRM (absolute when siteUrl is known). */
  url: string;
  caseNumber: string;
}

export interface WorkItemComment {
  body: string;
  /** Visible to the client in the portal (a published case comment). */
  published: boolean;
  createdAt: string;
}

/** Per-connection settings (mod_client_portal_connections.config). */
export interface ConnectionConfig {
  /** Which record kinds sync (default: case + case_comment). */
  kinds?: LocalKind[];
  /** Only cases of these types / with any of these labels / these accounts. */
  types?: string[];
  labels?: string[];
  accountIds?: string[];
  /** Which comments go out: none, only client-visible ones (default), all. */
  comments?: "none" | "published" | "all";
  /** CRM status → category (defaults: DEFAULT_STATUS_MAP). */
  statusMap?: Record<string, StatusCategory>;
  /** Category → CRM status for incoming changes (defaults below). */
  reverseStatusMap?: Partial<Record<StatusCategory, string>>;
  /** Provider-specific settings (team id, repo, board, database id…). */
  provider?: Record<string, unknown>;
}

export interface Connection {
  id: string;
  provider: string;
  label: string;
  status: "active" | "paused" | "error";
  direction: "push" | "pull" | "both";
  config: ConnectionConfig;
  cursor: unknown;
}

/** A row of mod_client_portal_sync_outbox. */
export interface OutboxChange {
  id: number;
  connection_id: string;
  local_kind: LocalKind;
  local_id: string;
  op: "upsert" | "delete";
  changed_fields: string[];
  changed_at: string;
}

/** A row of mod_client_portal_external_links. */
export interface ExternalLink {
  connection_id: string;
  local_kind: LocalKind;
  local_id: string;
  external_id: string;
  external_url: string | null;
  external_version: string | null;
  last_synced_at: string;
}

/** The case/comment a change is about, as loaded by the hub. */
export type LocalRecord =
  | {
      kind: "case";
      id: string;
      case_number: string;
      subject: string | null;
      description: string | null;
      status: string;
      priority: string | null;
      type: string | null;
      labels: string[];
      account_id: string | null;
      updated_at: string;
    }
  | {
      kind: "case_comment";
      id: string;
      case_id: string;
      comment_body: string;
      is_published: boolean;
      origin: string;
      created_at: string;
    };

export interface PushResult {
  externalId: string;
  externalUrl?: string | null;
  version?: string | null;
}

/** A change that happened in the external tool. */
export interface ExternalChange {
  /** Unique per event (webhook delivery id, or id + version) — dedupe key. */
  eventKey: string;
  kind: "case" | "case_comment";
  externalId: string;
  /** For comments: the external id of the issue they belong to. */
  parentExternalId?: string;
  version?: string;
  patch: {
    statusCategory?: StatusCategory;
    priority?: WorkPriority;
    labels?: string[];
    title?: string;
    body?: string;
  };
}

export interface SyncContext {
  connection: Connection;
  /** The connection's decrypted secret (token), if the adapter stored one. */
  secret: () => Promise<string | null>;
  siteUrl: string;
}

export interface SyncProvider {
  /** Matches mod_client_portal_providers.slug. */
  slug: string;
  /**
   * Create or update the external object for a local record. `link` is the
   * existing external object, if any. Return null to skip.
   */
  push: (
    item:
      | {
          kind: "case";
          workItem: WorkItem;
          record: LocalRecord & { kind: "case" };
        }
      | {
          kind: "case_comment";
          comment: WorkItemComment;
          record: LocalRecord & { kind: "case_comment" };
          parentLink: ExternalLink | null;
        },
    link: ExternalLink | null,
    ctx: SyncContext,
  ) => Promise<PushResult | null>;
  /** Polling providers: changes since the cursor. */
  pull?: (
    cursor: unknown,
    ctx: SyncContext,
  ) => Promise<{ changes: ExternalChange[]; cursor: unknown }>;
}
