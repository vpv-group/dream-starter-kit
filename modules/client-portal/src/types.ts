/**
 * Shapes returned by the portal's database functions (002–003 migrations).
 * Clients never read CRM tables: these are the client-safe projections.
 */

export type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

/** A CRM case status as clients see it (site settings → status_labels). */
export interface StatusView {
  value: string;
  label: string;
  /** A Tone (neutral, info, success, warning, destructive). */
  tone: string;
  waiting: boolean;
  closed: boolean;
}

export interface PicklistOption {
  value: string;
  label: string;
  tone: string;
}

export interface PortalClient {
  /** Null while staff preview an account (they aren't one of its contacts). */
  contact_id: string | null;
  name: string | null;
  first_name: string | null;
  email: string | null;
  visibility: "own" | "account";
  accounts: { id: string; name: string }[];
}

/** mod_client_portal_partner() (0.6.0): a Partner user, or staff previewing one. */
export interface PortalPartner {
  is_partner: boolean;
  partner_org_id: string | null;
  preview: boolean;
  can: {
    read_messages: boolean;
    reply: boolean;
    internal_notes: boolean;
    read_quotes: boolean;
    edit_quotes: boolean;
  };
}

/** mod_client_portal_me(): who the caller is and what the portal offers. */
export interface PortalMe {
  /**
   * Set for Partner users (then `is_staff` is true on the page: they work
   * the team side, scoped by the database) and staff previewing a partner.
   */
  partner?: PortalPartner | null;
  /** False while staff preview an account (`preview`). */
  is_staff: boolean;
  /**
   * Staff previewing a workspace as its members see it (kit's header account
   * switcher): `client` is that workspace's Account, read-only. Missing on
   * migrations before 011.
   */
  preview?: boolean;
  /**
   * Staff on the client pages (013, view.ts): the switcher's workspace id, or
   * "all"; `preview` is true and `client` covers those Accounts. Null or
   * missing otherwise.
   */
  staff_view?: string | null;
  has_company_crm: boolean;
  features: {
    messaging: boolean;
    forms: boolean;
    quotes: boolean;
    reply_by_email: boolean;
  };
  types: string[];
  priorities: string[];
  labels: PicklistOption[];
  statuses: StatusView[];
  /** Null for staff (who work the client pages as staff on "All
   * workspaces", 014) and for people the portal doesn't admit. While
   * previewing, the previewed Account (no contact). */
  client: PortalClient | null;
}

export interface PortalCase {
  id: string;
  case_number: string;
  subject: string | null;
  status: StatusView;
  priority: string | null;
  type: string | null;
  labels: string[];
  is_closed: boolean;
  created_at: string;
  updated_at: string;
  closed_date: string | null;
  /** Opened by the caller (vs a colleague, with account visibility). */
  mine: boolean;
  contact_name: string | null;
  /** Staff only (014): the client's Account. */
  account_name?: string | null;
  owner_name: string | null;
  reply_count: number;
  last_activity_at: string;
}

export interface CaseTimelineItem {
  kind: "comment" | "email";
  id: string;
  at: string;
  body: string | null;
  subject?: string | null;
  via: "crm" | "portal" | "email" | "sync" | "api";
  author_kind: "client" | "staff";
  author_name: string | null;
  /** An internal note (only staff ever get these, 014). */
  internal?: boolean;
}

export interface PortalAttachment {
  id: string;
  owner_type: "case" | "case_comment" | "thread" | "message" | "quote";
  owner_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  /** Staff only (014): kept from the client. */
  internal?: boolean;
}

export interface PortalCaseDetail extends PortalCase {
  description: string | null;
  reply_address: string | null;
  can_reply: boolean;
  timeline: CaseTimelineItem[];
  attachments: PortalAttachment[];
}

export interface CaseList {
  total: number;
  rows: PortalCase[];
}

export type CaseFilter = "open" | "waiting" | "closed" | "all";

/** A CRM task shared with the client (crm 1.5 Visible to Client, 016). */
export interface PortalTask {
  id: string;
  subject: string | null;
  description: string | null;
  /** The CRM status value, and its label and tone from the CRM picklist. */
  status: string;
  status_label: string;
  status_tone: string;
  priority: string | null;
  /** The CRM Due Date (ActivityDate), `YYYY-MM-DD`. */
  due_date: string | null;
  is_closed: boolean;
  completed_at: string | null;
  /** The client owes it (Assigned to Client). */
  assigned_to_client: boolean;
  /** Its contact is the caller (vs a colleague, with account visibility). */
  mine: boolean;
  /** The caller may mark it done or reopen it. */
  can_complete: boolean;
  contact_name: string | null;
  /** The internal owner (Assigned To). */
  owner_name: string | null;
  /** Staff only: the client's Account. */
  account_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskList {
  total: number;
  rows: PortalTask[];
}

/** My Tasks (assigned to the client) or All Tasks (shared with them). */
export type TaskScope = "mine" | "all";
export type TaskFilter = "open" | "closed" | "all";

export interface ThreadSummary {
  id: string;
  subject: string;
  status: "open" | "closed";
  contact_id: string;
  contact_name: string | null;
  account_id: string | null;
  account_name: string | null;
  assigned_to: string | null;
  case_id: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  last_message_kind: "client" | "staff" | "system" | null;
  unread: number;
  created_at: string;
}

export interface Message {
  id: string;
  thread_id: string;
  author_id: string | null;
  author_kind: "client" | "staff" | "system";
  body: string;
  channel: "portal" | "email" | "sync";
  is_internal: boolean;
  created_at: string;
}

export type QuoteStatus =
  "draft" | "sent" | "accepted" | "declined" | "expired";

export interface Quote {
  id: string;
  number: string;
  opportunity_id: string | null;
  account_id: string | null;
  contact_id: string;
  title: string;
  status: QuoteStatus;
  currency: string;
  valid_until: string | null;
  subtotal: number;
  discount: number;
  tax_rate: number;
  total: number;
  notes: string | null;
  terms: string | null;
  sent_at: string | null;
  responded_at: string | null;
  accepted_by_name: string | null;
  decline_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuoteLine {
  id: string;
  quote_id: string;
  position: number;
  description: string;
  quantity: number;
  unit_price: number;
  amount: number;
}

/** A Payload form-builder form as the portal renders it. */
export interface PortalFormField {
  name: string;
  label: string;
  blockType:
    | "text"
    | "textarea"
    | "email"
    | "number"
    | "select"
    | "checkbox"
    | "country"
    | "state"
    | "message";
  required?: boolean;
  defaultValue?: string | number | boolean | null;
  options?: { label: string; value: string }[];
  /** Plain text for `message` blocks. */
  text?: string;
  width?: number | null;
}

export interface PortalForm {
  id: string;
  title: string;
  description: string | null;
  action: "case" | "opportunity" | "store";
  submitLabel: string;
  confirmation: string | null;
  fields: PortalFormField[];
}

/** Settings row (mod_client_portal_site), edited in /admin. */
export interface PortalSettings {
  access: "off" | "invited" | "everyone";
  /**
   * 0.3: `workspace` — a client's company is the CRM Account linked to their
   * active workspace (and every member of it is a client); `account` — the
   * contact's own Account plus their workspaces' Accounts.
   */
  tenancy: "account" | "workspace";
  default_visibility: "own" | "account";
  status_labels: Record<
    string,
    { label?: string; tone?: string; waiting?: boolean }
  >;
  client_types: string[];
  client_priorities: string[];
  reply_status: string;
  reopen_on_reply: boolean;
  assign_round_robin: boolean;
  messaging_enabled: boolean;
  forms_enabled: boolean;
  quotes_enabled: boolean;
  reply_by_email: boolean;
  reply_local: string;
  inbound_domain: string | null;
  email_to_case: boolean;
  quote_valid_days: number;
  quote_currency: string;
  quote_accept_stage: string;
  quote_terms: string | null;
}
