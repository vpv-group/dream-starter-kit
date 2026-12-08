/**
 * Who may use which CRM tool, and on which rows.
 *
 * `authorize` (index.ts) turns the MCP caller into a grant once per request.
 * Staff: `{ kind: "staff", role, scopeId }`, the role coming from
 * `mod_crm_role()` in the company CRM (derived from Roles & Permissions).
 * Partner users (CRM 1.7, kit ≥ 2.16, Partners on in CRM settings):
 * `{ kind: "partner", …, accountIds, contactIds, opportunityIds }` from
 * `mod_crm_partner_scope()` — without changing any tool:
 *
 * - every tool declares `{ object, action, account_scoped }` (`CrmToolAccess`)
 *   and `toolVisible` decides from that whether the grant sees it;
 * - every record query goes through `limitToGrant`, which does nothing for
 *   staff and keeps a partner to rows tied to their accounts.
 *
 * The database stays the real gate: the tools run as the caller, so RLS
 * applies even if a filter here had a bug.
 */
import type { CrmObjectKey } from "../../registry";

export type CrmRole = "admin" | "manager" | "rep" | "read_only";

export const CRM_ROLES: readonly CrmRole[] = [
  "admin",
  "manager",
  "rep",
  "read_only",
];

interface GrantBase {
  /** The caller's Supabase user id. */
  userId: string;
  /** The caller's CRM role; null when they have no CRM yet. */
  role: CrmRole | null;
  /** The CRM (mod_crm_settings.scope_id); null when there is none yet. */
  scopeId: string | null;
}

/** A staff member in the company CRM (the only kind today). */
export interface CrmStaffGrant extends GrantBase {
  kind: "staff";
}

/**
 * A Partner user limited to their partner company's assigned accounts and
 * contacts (CRM 1.7). `contactIds` and `opportunityIds` are what those
 * reach, resolved once in `authorize` (mod_crm_partner_scope), so
 * activities linked to them can be found. Their `role` is "rep" here: the
 * database decides what they may do (Roles & Permissions → Partner).
 */
export interface CrmPartnerGrant extends GrantBase {
  kind: "partner";
  accountIds: string[];
  contactIds?: string[];
  opportunityIds?: string[];
}

export type CrmGrant = CrmStaffGrant | CrmPartnerGrant;

export type CrmAction = "read" | "create" | "write" | "delete" | "admin";

/** What a tool touches. `object: "any"` = the object is an argument. */
export interface CrmToolAccess {
  object: CrmObjectKey | "any" | "workspace";
  action: CrmAction;
  /** Usable by a caller limited to some accounts (a future Partner). */
  account_scoped: boolean;
}

/** Objects a partner could reach through their accounts (not leads). */
export const ACCOUNT_SCOPED_OBJECTS: readonly CrmObjectKey[] = [
  "account",
  "contact",
  "opportunity",
  "case",
  "task",
  "event",
  "note",
];

/** Whether a grant's role allows an action at all (rows are RLS's call). */
export function roleAllows(role: CrmRole | null, action: CrmAction): boolean {
  if (!role) return false;
  switch (action) {
    case "read":
      return true;
    case "create":
    case "write":
    case "delete":
      return role !== "read_only";
    case "admin":
      return role === "admin";
  }
}

/** Whether this caller sees a tool in the tool list. */
export function toolVisible(
  access: CrmToolAccess,
  grant: CrmGrant | null | undefined,
): boolean {
  if (!grant?.scopeId || !grant.role) return false;
  if (!roleAllows(grant.role, access.action)) return false;
  if (grant.kind === "partner") {
    if (!access.account_scoped) return false;
    if (access.object === "lead" || access.object === "workspace") return false;
  }
  return true;
}

/** Whether this caller may work with an object at all (leads: staff only). */
export function objectAllowed(
  object: CrmObjectKey,
  grant: CrmGrant | null | undefined,
): boolean {
  if (!grant) return false;
  return grant.kind === "staff" || ACCOUNT_SCOPED_OBJECTS.includes(object);
}

/** The PostgREST builder methods limitToGrant needs. */
export interface GrantFilterable<T = unknown> {
  in(column: string, values: readonly unknown[]): T;
  or(filters: string): T;
}

const NONE = "00000000-0000-0000-0000-000000000000";
const list = (ids: readonly string[] | undefined) =>
  ids && ids.length > 0 ? ids : [NONE];
const inList = (column: string, ids: readonly string[] | undefined) =>
  `${column}.in.(${list(ids).join(",")})`;

/**
 * Limit a query on an object's table to the rows this grant may see.
 * Staff: unchanged. Partner: rows tied to their accounts —
 * - accounts: the granted ids;
 * - contacts, opportunities, cases: `account_id`;
 * - tasks, events, notes: any of the link columns (`account_id`,
 *   `contact_id`, `opportunity_id`) pointing into the granted accounts;
 * - associations: either end is a granted account;
 * - leads: nothing (leads aren't account-scoped).
 */
export function limitToGrant<T>(
  builder: T,
  object: CrmObjectKey | "association",
  grant: CrmGrant,
): T {
  if (grant.kind === "staff") return builder;
  // Any PostgREST filter builder (typed loosely: the builders' generics
  // are too deep to constrain here).
  const query = builder as unknown as GrantFilterable<T>;
  const accounts = grant.accountIds;
  switch (object) {
    case "account":
      return query.in("id", list(accounts));
    case "contact":
      return query.or(
        [inList("id", grant.contactIds), inList("account_id", accounts)].join(
          ",",
        ),
      );
    case "opportunity":
      return query.or(
        [
          inList("account_id", accounts),
          inList("contact_id", grant.contactIds),
        ].join(","),
      );
    case "case":
    case "task":
    case "event":
    case "note":
      return query.or(
        [
          inList("account_id", accounts),
          inList("contact_id", grant.contactIds),
          inList("opportunity_id", grant.opportunityIds),
        ].join(","),
      );
    case "association":
      return query.or(
        [
          `and(from_object.eq.account,${inList("from_id", accounts)})`,
          `and(to_object.eq.account,${inList("to_id", accounts)})`,
        ].join(","),
      );
    case "lead":
      return query.in("id", [NONE]);
  }
}
