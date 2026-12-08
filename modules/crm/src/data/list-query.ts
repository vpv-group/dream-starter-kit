/**
 * List-view state ⇄ URL params ⇄ a PostgREST query spec. Pure, so the list
 * page, CSV export and tests share one implementation.
 */
import type { CrmObjectKey } from "../registry";
import { CRM_OBJECTS } from "../registry";

export type FilterOp =
  | "eq"
  | "neq"
  | "in"
  | "ilike"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "is_null"
  | "not_null";

export interface ListFilter {
  column: string;
  op: FilterOp;
  value?: string | string[];
}

export interface ListView {
  id: string;
  label: string;
  /** Filters added by the view itself (not removable chips). */
  filters: (ctx: { userId: string; today: string }) => ListFilter[];
  sort?: { column: string; asc: boolean };
  /** Recently viewed: ids come from mod_crm_recent_items. */
  recent?: boolean;
}

const mine = (ctx: { userId: string }): ListFilter => ({
  column: "owner_id",
  op: "eq",
  value: ctx.userId,
});

const monthEnd = (today: string) => {
  const d = new Date(`${today}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))
    .toISOString()
    .slice(0, 10);
};
const monthStart = (today: string) => `${today.slice(0, 7)}-01`;

export const LIST_VIEWS: Record<CrmObjectKey, ListView[]> = {
  account: [
    { id: "recent", label: "Recently Viewed", filters: () => [], recent: true },
    { id: "all", label: "All Accounts", filters: () => [] },
    { id: "my", label: "My Accounts", filters: (c) => [mine(c)] },
    {
      id: "signed_up",
      label: "Signed-up Organizations",
      filters: () => [{ column: "linked_org_id", op: "not_null" }],
    },
    {
      id: "customers",
      label: "Customers",
      filters: () => [{ column: "type", op: "ilike", value: "Customer%" }],
    },
  ],
  contact: [
    { id: "recent", label: "Recently Viewed", filters: () => [], recent: true },
    { id: "all", label: "All Contacts", filters: () => [] },
    { id: "my", label: "My Contacts", filters: (c) => [mine(c)] },
    {
      id: "signed_up",
      label: "Product Users",
      filters: () => [{ column: "linked_user_id", op: "not_null" }],
      sort: { column: "signed_up_at", asc: false },
    },
  ],
  lead: [
    { id: "recent", label: "Recently Viewed", filters: () => [], recent: true },
    {
      id: "open",
      label: "All Open Leads",
      filters: () => [{ column: "is_converted", op: "eq", value: "false" }],
    },
    {
      id: "my_open",
      label: "My Open Leads",
      filters: (c) => [
        mine(c),
        { column: "is_converted", op: "eq", value: "false" },
      ],
    },
    {
      id: "converted",
      label: "Converted Leads",
      filters: () => [{ column: "is_converted", op: "eq", value: "true" }],
    },
  ],
  opportunity: [
    { id: "recent", label: "Recently Viewed", filters: () => [], recent: true },
    {
      id: "open",
      label: "All Open",
      filters: () => [{ column: "is_closed", op: "eq", value: "false" }],
      sort: { column: "close_date", asc: true },
    },
    {
      id: "my_open",
      label: "My Open",
      filters: (c) => [
        mine(c),
        { column: "is_closed", op: "eq", value: "false" },
      ],
      sort: { column: "close_date", asc: true },
    },
    {
      id: "closing_this_month",
      label: "Closing This Month",
      filters: (c) => [
        { column: "is_closed", op: "eq", value: "false" },
        { column: "close_date", op: "gte", value: monthStart(c.today) },
        { column: "close_date", op: "lte", value: monthEnd(c.today) },
      ],
      sort: { column: "close_date", asc: true },
    },
    {
      id: "won",
      label: "Won",
      filters: () => [{ column: "is_won", op: "eq", value: "true" }],
      sort: { column: "close_date", asc: false },
    },
    { id: "all", label: "All Opportunities", filters: () => [] },
  ],
  task: [
    {
      id: "my_open",
      label: "My Open Tasks",
      filters: (c) => [
        mine(c),
        { column: "is_closed", op: "eq", value: "false" },
      ],
      sort: { column: "activity_date", asc: true },
    },
    {
      id: "overdue",
      label: "Overdue",
      filters: (c) => [
        mine(c),
        { column: "is_closed", op: "eq", value: "false" },
        { column: "activity_date", op: "lt", value: c.today },
      ],
      sort: { column: "activity_date", asc: true },
    },
    {
      id: "today",
      label: "Due Today",
      filters: (c) => [
        mine(c),
        { column: "is_closed", op: "eq", value: "false" },
        { column: "activity_date", op: "eq", value: c.today },
      ],
    },
    {
      id: "completed",
      label: "Completed",
      filters: (c) => [
        mine(c),
        { column: "is_closed", op: "eq", value: "true" },
      ],
      sort: { column: "completed_date_time", asc: false },
    },
    { id: "all", label: "All Tasks", filters: () => [] },
  ],
  event: [
    {
      id: "upcoming",
      label: "Upcoming",
      filters: (c) => [
        { column: "start_date_time", op: "gte", value: c.today },
      ],
      sort: { column: "start_date_time", asc: true },
    },
    { id: "all", label: "All Events", filters: () => [] },
  ],
  note: [{ id: "all", label: "All Notes", filters: () => [] }],
  case: [
    { id: "recent", label: "Recently Viewed", filters: () => [], recent: true },
    {
      id: "open",
      label: "All Open Cases",
      filters: () => [{ column: "is_closed", op: "eq", value: "false" }],
      sort: { column: "created_at", asc: false },
    },
    {
      id: "my_open",
      label: "My Open Cases",
      filters: (c) => [
        mine(c),
        { column: "is_closed", op: "eq", value: "false" },
      ],
      sort: { column: "created_at", asc: false },
    },
    {
      id: "escalated",
      label: "Escalated",
      filters: () => [
        { column: "is_escalated", op: "eq", value: "true" },
        { column: "is_closed", op: "eq", value: "false" },
      ],
    },
    {
      id: "portal",
      label: "From the Portal",
      filters: () => [{ column: "origin", op: "eq", value: "Portal" }],
      sort: { column: "created_at", asc: false },
    },
    {
      id: "closed",
      label: "Closed Cases",
      filters: () => [{ column: "is_closed", op: "eq", value: "true" }],
      sort: { column: "closed_date", asc: false },
    },
    { id: "all", label: "All Cases", filters: () => [] },
  ],
};

/** Columns searched by the list's "Search this list…" box. */
export const SEARCH_COLUMNS: Record<CrmObjectKey, string[]> = {
  account: ["name", "website", "billing_city"],
  contact: ["name", "email", "title"],
  lead: ["name", "company", "email"],
  opportunity: ["name", "next_step"],
  case: ["subject", "case_number", "supplied_email"],
  task: ["subject"],
  event: ["subject", "location"],
  note: ["title", "body"],
};

export interface ListState {
  view: string;
  q: string;
  sort?: { column: string; asc: boolean };
  page: number;
  pageSize: number;
  filters: ListFilter[];
}

export const PAGE_SIZES = [10, 25, 50, 100] as const;

export function defaultView(object: CrmObjectKey): string {
  const views = LIST_VIEWS[object];
  return (views.find((v) => !v.recent) ?? views[0])?.id ?? "all";
}

const FILTER_RE =
  /^([a-zA-Z0-9_]+)\.(eq|neq|in|ilike|gt|gte|lt|lte|is_null|not_null)(?:\.(.*))?$/;

/** Parse list state from URL search params (`view`, `q`, `sort`, `page`, `size`, `f`). */
export function parseListState(
  object: CrmObjectKey,
  params: URLSearchParams,
): ListState {
  const views = LIST_VIEWS[object];
  const view = views.some((v) => v.id === params.get("view"))
    ? (params.get("view") ?? "")
    : defaultView(object);
  const sortRaw = params.get("sort");
  const known = new Set(CRM_OBJECTS[object].fields.map((f) => f.column));
  let sort: ListState["sort"];
  if (sortRaw) {
    const asc = !sortRaw.startsWith("-");
    const column = sortRaw.replace(/^-/, "");
    if (known.has(column)) sort = { column, asc };
  }
  const size = Number(params.get("size"));
  const filters: ListFilter[] = [];
  for (const raw of params.getAll("f")) {
    const m = FILTER_RE.exec(raw);
    if (!m?.[1] || !known.has(m[1])) continue;
    const op = m[2] as FilterOp;
    const value = op === "in" ? (m[3] ?? "").split("|").filter(Boolean) : m[3];
    filters.push({ column: m[1], op, value });
  }
  return {
    view,
    q: (params.get("q") ?? "").slice(0, 100),
    sort,
    page: Math.max(1, Math.floor(Number(params.get("page")) || 1)),
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : 10,
    filters,
  };
}

/** Serialize list state back to URL params (defaults omitted). */
export function listStateToParams(
  object: CrmObjectKey,
  s: ListState,
): URLSearchParams {
  const p = new URLSearchParams();
  if (s.view !== defaultView(object)) p.set("view", s.view);
  if (s.q) p.set("q", s.q);
  if (s.sort) p.set("sort", `${s.sort.asc ? "" : "-"}${s.sort.column}`);
  if (s.page > 1) p.set("page", String(s.page));
  if (s.pageSize !== 10) p.set("size", String(s.pageSize));
  for (const f of s.filters) {
    const v = Array.isArray(f.value) ? f.value.join("|") : f.value;
    p.append(
      "f",
      v === undefined ? `${f.column}.${f.op}` : `${f.column}.${f.op}.${v}`,
    );
  }
  return p;
}

/** Strip characters with meaning in PostgREST `or=(…)` filters. */
export function sanitizeSearch(q: string): string {
  return q
    .replace(/[,()*\\"%:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface QuerySpec {
  filters: ListFilter[];
  /** PostgREST `or` expression for the search box, or null. */
  or: string | null;
  order: { column: string; asc: boolean };
  range: [number, number];
  recent: boolean;
}

export function buildQuerySpec(
  object: CrmObjectKey,
  s: ListState,
  ctx: { userId: string; today: string },
): QuerySpec {
  const view =
    LIST_VIEWS[object].find((v) => v.id === s.view) ?? LIST_VIEWS[object][0];
  const q = sanitizeSearch(s.q);
  const or = q
    ? SEARCH_COLUMNS[object].map((c) => `${c}.ilike.*${q}*`).join(",")
    : null;
  const from = (s.page - 1) * s.pageSize;
  return {
    filters: [...(view?.filters(ctx) ?? []), ...s.filters],
    or,
    order: s.sort ??
      view?.sort ?? { column: CRM_OBJECTS[object].titleField, asc: true },
    range: [from, from + s.pageSize - 1],
    recent: view?.recent === true,
  };
}

/** Minimal shape of a PostgREST filter builder (keeps this file framework-free). */
export interface FilterBuilder<T> {
  eq(column: string, value: unknown): T;
  neq(column: string, value: unknown): T;
  in(column: string, values: readonly unknown[]): T;
  ilike(column: string, pattern: string): T;
  gt(column: string, value: unknown): T;
  gte(column: string, value: unknown): T;
  lt(column: string, value: unknown): T;
  lte(column: string, value: unknown): T;
  is(column: string, value: null): T;
  not(column: string, operator: string, value: unknown): T;
  or(filters: string): T;
}

export function applyFilters<T extends FilterBuilder<T>>(
  qb: T,
  spec: QuerySpec,
): T {
  let q = qb;
  for (const f of spec.filters) {
    const v = f.value;
    switch (f.op) {
      case "eq":
        q = q.eq(f.column, v);
        break;
      case "neq":
        q = q.neq(f.column, v);
        break;
      case "in":
        q = q.in(f.column, Array.isArray(v) ? v : [v]);
        break;
      case "ilike":
        q = q.ilike(f.column, String(v));
        break;
      case "gt":
        q = q.gt(f.column, v);
        break;
      case "gte":
        q = q.gte(f.column, v);
        break;
      case "lt":
        q = q.lt(f.column, v);
        break;
      case "lte":
        q = q.lte(f.column, v);
        break;
      case "is_null":
        q = q.is(f.column, null);
        break;
      case "not_null":
        q = q.not(f.column, "is", null);
        break;
    }
  }
  if (spec.or) q = q.or(spec.or);
  return q;
}

// ---------------------------------------------------------------------------
// PostgREST logic trees (`or=(…)`, `and(…)`): OR groups of filters and
// keyset paging, for callers that combine several conditions in one query
// (the MCP `crm_list_records` tool). Values are always double-quoted, so
// commas, dots and parentheses in them are literal.
// ---------------------------------------------------------------------------

/** A value inside a logic tree, quoted. */
export function treeValue(value: unknown): string {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * One filter as a logic-tree condition (`column.op.value`). `column` may be
 * a JSON path (`custom_fields->>Renewal__c`). `ilike` patterns use `%` or
 * `*` as the wildcard.
 */
export function filterCondition(f: ListFilter): string {
  const v = f.value;
  switch (f.op) {
    case "is_null":
      return `${f.column}.is.null`;
    case "not_null":
      return `${f.column}.not.is.null`;
    case "in":
      return `${f.column}.in.(${(Array.isArray(v) ? v : [v ?? ""])
        .map(treeValue)
        .join(",")})`;
    case "ilike":
      return `${f.column}.ilike.${treeValue(String(v ?? "").replace(/%/g, "*"))}`;
    default:
      return `${f.column}.${f.op}.${treeValue(v ?? "")}`;
  }
}

/** All of the conditions (one condition stays as it is). */
export function treeAnd(conditions: readonly string[]): string {
  return conditions.length === 1
    ? (conditions[0] ?? "")
    : `and(${conditions.join(",")})`;
}

/** Any of the conditions (one condition stays as it is). */
export function treeOr(conditions: readonly string[]): string {
  return conditions.length === 1
    ? (conditions[0] ?? "")
    : `or(${conditions.join(",")})`;
}

/**
 * Keyset paging: rows after the last one returned, for an order of
 * `column` (nulls last) then `id`.
 */
export function afterCondition(
  column: string,
  asc: boolean,
  last: unknown,
  lastId: string,
): string {
  const idAfter = `id.gt.${treeValue(lastId)}`;
  if (last === null || last === undefined)
    return `and(${column}.is.null,${idAfter})`;
  const v = treeValue(last);
  return `or(${column}.${asc ? "gt" : "lt"}.${v},and(${column}.eq.${v},${idAfter}),${column}.is.null)`;
}
