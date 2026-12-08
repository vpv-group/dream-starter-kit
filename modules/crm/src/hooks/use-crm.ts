"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";
import { isWorkspaceMode, useAuthConfig, useMyWorkspaces } from "@acme/app";

import type { CrmDb } from "../data/db";
import type { FilterBuilder, ListState } from "../data/list-query";
import type { Database, Json } from "../db/database.types";
import type {
  CrmObjectKey,
  CustomFieldDefinition,
  FieldDef,
} from "../registry";
import { str, todayIso } from "../data/format";
import { applyFilters, buildQuerySpec } from "../data/list-query";
import { CRM_OBJECTS, mergeCustomFields } from "../registry";

export type { CrmDb } from "../data/db";
export type CrmRow = Record<string, unknown> & { id: string };
type Tables = Database["public"]["Tables"];
export type PicklistValue = Tables["mod_crm_picklist_values"]["Row"];
export type Workspace = Tables["mod_crm_settings"]["Row"];

/** The kit's Supabase client, typed with the CRM tables. */
export function useCrmDb(): CrmDb {
  // Needed in hosts whose generated types don't include the CRM tables yet
  // (unnecessary once `pnpm db:gen-types` has run with the CRM installed).
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  return useSupabase() as unknown as CrmDb;
}

/** Untyped access for tables chosen at runtime (registry-driven pages). */
function dyn(db: CrmDb) {
  return db as unknown as SupabaseClient;
}

export const crmKeys = {
  all: ["crm"] as const,
  status: ["crm", "status"] as const,
  workspace: ["crm", "workspace"] as const,
  members: ["crm", "members"] as const,
  picklists: ["crm", "picklists"] as const,
  fieldDefs: ["crm", "field-defs"] as const,
  list: (o: CrmObjectKey) => ["crm", "list", o] as const,
  record: (o: CrmObjectKey, id: string) => ["crm", "record", o, id] as const,
  timeline: (o: CrmObjectKey, id: string) =>
    ["crm", "timeline", o, id] as const,
  related: (o: CrmObjectKey) => ["crm", "related", o] as const,
  lookup: (o: CrmObjectKey) => ["crm", "lookup", o] as const,
  dashboard: ["crm", "dashboard"] as const,
  associations: ["crm", "associations"] as const,
  caseComments: (caseId: string) => ["crm", "case-comments", caseId] as const,
  recordLinks: ["crm", "record-links"] as const,
};

async function unwrap<R extends { data: unknown; error: unknown }>(
  p: PromiseLike<R>,
): Promise<NonNullable<R["data"]>> {
  const { data, error } = await p;
  if (error) throw error instanceof Error ? error : new Error(messageOf(error));
  return data as NonNullable<R["data"]>;
}

/** For tables chosen at runtime (untyped client): the caller names the row type. */
async function unwrapAs<T>(
  p: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw error instanceof Error ? error : new Error(messageOf(error));
  return data as T;
}

export function messageOf(err: unknown): string {
  if (err && typeof err === "object" && "message" in err)
    return String(err.message);
  return "Something went wrong";
}

export function useUserId(): string | null {
  return useSession().user?.id ?? null;
}

// ---------------------------------------------------------------------------
// Scope (which CRM), members, configuration
// ---------------------------------------------------------------------------

/**
 * The caller's current CRM. In Teams/Both mode it is the active workspace's
 * CRM; in Individuals mode (or with no workspace) the user's personal CRM.
 * `workspace` is the scope id (the organization id, or the user id for a
 * personal CRM) that every CRM row carries as `scope_id`.
 */
export interface WorkspaceStatus {
  workspace: string;
  org_id: string | null;
  personal: boolean;
  /**
   * The caller's CRM role. "partner" = a Partner user (CRM 1.7): the company
   * CRM, limited to their partner company's records.
   */
  role: "admin" | "manager" | "rep" | "read_only" | "partner" | null;
  receives_signups: boolean;
  /** Partner users: their partner company. */
  partner_org_id?: string | null;
  /** The company CRM (receives sign-ups) — staff always work here. */
  company: boolean;
  /** Who may use the CRM: staff only (default) or everyone signed in. */
  access: CrmAccess;
  created: boolean;
  is_staff: boolean;
}

export type CrmAccess = "staff" | "everyone";

/** Where the company CRM's settings live: its module page in /admin. */
export const CRM_ADMIN_SETTINGS_HREF = "/admin/module-settings/crm";

/**
 * Which workspace's CRM to open: mirrors the host's getActiveOrg()
 * (last active workspace, else the oldest membership), always validated
 * against the user's own memberships, and only in Teams/Both mode.
 */
export function useActiveWorkspaceId(): {
  ready: boolean;
  orgId: string | null;
} {
  const db = useCrmDb();
  const userId = useUserId();
  const settings = useAuthConfig();
  const workspaceMode = isWorkspaceMode(settings);
  const workspaces = useMyWorkspaces();
  const profile = useQuery({
    queryKey: ["crm", "last-org", userId],
    enabled: !!userId && workspaceMode,
    queryFn: async () => {
      const { data } = await dyn(db)
        .from("profiles")
        .select("last_org_id")
        .eq("id", userId ?? "")
        .maybeSingle();
      return (data?.last_org_id ?? null) as string | null;
    },
  });
  if (!workspaceMode) return { ready: !!userId, orgId: null };
  if (!workspaces.data || profile.isPending)
    return { ready: false, orgId: null };
  const list = workspaces.data;
  const active = list.find((w) => w.id === profile.data) ?? list[0] ?? null;
  return { ready: true, orgId: active?.id ?? null };
}

export function useWorkspaceStatus() {
  const db = useCrmDb();
  const qc = useQueryClient();
  const userId = useUserId();
  const target = useActiveWorkspaceId();
  const lastScope = useRef<string | null>(null);
  const q = useQuery({
    queryKey: [...crmKeys.status, userId, target.orgId],
    enabled: !!userId && target.ready,
    staleTime: 60_000,
    queryFn: async (): Promise<WorkspaceStatus> => {
      // Partner users work in the company CRM (never one of their own).
      const partner = (await unwrap(
        dyn(db).rpc("mod_crm_partner_ensure_scope", {}),
      ).catch(() => null)) as unknown as
        (Omit<WorkspaceStatus, "workspace"> & { scope_id: string }) | null;
      if (partner?.scope_id) return { ...partner, workspace: partner.scope_id };
      const raw = (await unwrap(
        db.rpc("mod_crm_ensure_scope", { _org: target.orgId ?? undefined }),
      )) as unknown as Omit<WorkspaceStatus, "workspace"> & {
        scope_id: string;
      };
      return { ...raw, workspace: raw.scope_id };
    },
  });
  const scope = q.data?.workspace ?? null;
  useEffect(() => {
    // Switching workspaces switches CRMs: drop the previous CRM's cache.
    if (scope && lastScope.current && lastScope.current !== scope) {
      qc.removeQueries({
        queryKey: crmKeys.all,
        predicate: (query) => query.queryKey[1] !== "status",
      });
    }
    lastScope.current = scope;
  }, [scope, qc]);
  return q;
}

/** The current CRM's scope id, once known. */
export function useScopeId(): string | null {
  return useWorkspaceStatus().data?.workspace ?? null;
}

export function useWorkspace() {
  const db = useCrmDb();
  const scope = useScopeId();
  return useQuery({
    queryKey: [...crmKeys.workspace, scope],
    enabled: !!scope,
    queryFn: () =>
      unwrap(
        db
          .from("mod_crm_settings")
          .select("*")
          .eq("scope_id", scope ?? "")
          .single(),
      ),
  });
}

export function useUpdateWorkspace() {
  const db = useCrmDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      patch: Tables["mod_crm_settings"]["Update"] & { scope_id: string },
    ) => {
      const { scope_id, ...rest } = patch;
      await unwrap(
        db.from("mod_crm_settings").update(rest).eq("scope_id", scope_id),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: crmKeys.all }),
  });
}

/** Staff: make this CRM the operator CRM (receives product sign-ups). */
export function useSetOperatorCrm() {
  const db = useCrmDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { scope: string; on: boolean }) => {
      await unwrap(
        db.rpc("mod_crm_set_operator_crm", {
          _scope: input.scope,
          _on: input.on,
        }),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: crmKeys.all }),
  });
}

export interface Member {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  email: string | null;
  /** CRM role: admin | manager | rep | read_only. */
  role: string;
  /** Workspace role (owner | admin | member); null in a personal CRM. */
  workspace_role: string | null;
  /** Admin-set CRM role override for a member, if any. */
  role_override: string | null;
  sync_mailbox: boolean;
}

export function useMembers() {
  const db = useCrmDb();
  const status = useWorkspaceStatus();
  const org = status.data?.workspace ?? null;
  const q = useQuery({
    queryKey: [...crmKeys.members, org],
    enabled: !!org && !!status.data?.role,
    staleTime: 60_000,
    queryFn: () =>
      unwrap(
        db.rpc("mod_crm_workspace_members", { _scope: org ?? "" }),
      ) as Promise<Member[]>,
  });
  const byId = useMemo(
    () => new Map((q.data ?? []).map((m) => [m.user_id, m])),
    [q.data],
  );
  return { ...q, byId };
}

export function memberName(m: Member | undefined): string {
  return m?.display_name ?? m?.email ?? "Unknown";
}

export function usePicklists() {
  const db = useCrmDb();
  const status = useWorkspaceStatus();
  const scope = status.data?.workspace ?? null;
  const q = useQuery({
    queryKey: [...crmKeys.picklists, scope],
    enabled: !!scope && !!status.data?.role,
    staleTime: 5 * 60_000,
    queryFn: () =>
      unwrap(
        db
          .from("mod_crm_picklist_values")
          .select("*")
          .eq("scope_id", scope ?? "")
          .order("sort_order"),
      ),
  });
  const options = useMemo(() => {
    const map = new Map<string, PicklistValue[]>();
    for (const v of q.data ?? []) {
      const k = `${v.object}.${v.field}`;
      map.set(k, [...(map.get(k) ?? []), v]);
    }
    return map;
  }, [q.data]);
  /** Values for a field, active only unless `all`, optionally pipeline-scoped. */
  const get = useCallback(
    (
      object: string,
      field: string,
      opts: { all?: boolean; pipelineId?: string | null } = {},
    ) =>
      (options.get(`${object}.${field}`) ?? []).filter(
        (v) =>
          (opts.all === true || v.is_active) &&
          (!opts.pipelineId ||
            !v.pipeline_id ||
            v.pipeline_id === opts.pipelineId),
      ),
    [options],
  );
  const find = useCallback(
    (object: string, field: string, value: unknown) =>
      (options.get(`${object}.${field}`) ?? []).find((v) => v.value === value),
    [options],
  );
  return { ...q, get, find };
}

export function useFieldDefinitions() {
  const db = useCrmDb();
  const status = useWorkspaceStatus();
  const scope = status.data?.workspace ?? null;
  return useQuery({
    queryKey: [...crmKeys.fieldDefs, scope],
    enabled: !!scope && !!status.data?.role,
    staleTime: 5 * 60_000,
    queryFn: () =>
      unwrap(
        db
          .from("mod_crm_field_definitions")
          .select("*")
          .eq("scope_id", scope ?? "")
          .order("sort_order"),
      ),
  });
}

/** Standard + custom fields for an object. */
export function useObjectFields(object: CrmObjectKey): FieldDef[] {
  const defs = useFieldDefinitions();
  return useMemo(
    () =>
      mergeCustomFields(
        object,
        (defs.data ?? []) as unknown as CustomFieldDefinition[],
      ),
    [object, defs.data],
  );
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

export interface ListResult {
  rows: CrmRow[];
  count: number;
}

export function useRecordList(object: CrmObjectKey, state: ListState) {
  const db = useCrmDb();
  const userId = useUserId();
  const scope = useScopeId();
  return useQuery({
    queryKey: [...crmKeys.list(object), state, userId, scope],
    enabled: !!userId && !!scope,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ListResult> => {
      const spec = buildQuerySpec(object, state, {
        userId: userId ?? "",
        today: todayIso(),
      });
      const table = CRM_OBJECTS[object].table;
      let ids: string[] | null = null;
      if (spec.recent) {
        const recent = await unwrap(
          db
            .from("mod_crm_recent_items")
            .select("record_id")
            .eq("scope_id", scope ?? "")
            .eq("object", object)
            .order("viewed_at", { ascending: false })
            .limit(200),
        );
        ids = recent.map((r) => r.record_id);
      }
      let q = dyn(db)
        .from(table)
        .select("*", { count: "estimated" })
        .eq("scope_id", scope ?? "")
        .is("deleted_at", null);
      if (ids)
        q = q.in(
          "id",
          ids.length ? ids : ["00000000-0000-0000-0000-000000000000"],
        );
      q = applyFilters(
        q as unknown as FilterBuilder<never>,
        spec,
      ) as unknown as typeof q;
      const { data, error, count } = await q
        .order(spec.order.column, {
          ascending: spec.order.asc,
          nullsFirst: false,
        })
        .order("id")
        .range(spec.range[0], spec.range[1]);
      if (error) throw new Error(error.message);
      let rows = data as CrmRow[];
      if (ids && !state.sort) {
        const pos = new Map(ids.map((id, i) => [id, i]));
        rows = [...rows].sort(
          (a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0),
        );
      }
      return { rows, count: count ?? rows.length };
    },
  });
}

export function useRecord(object: CrmObjectKey, id: string | null | undefined) {
  const db = useCrmDb();
  return useQuery({
    queryKey: crmKeys.record(object, id ?? ""),
    enabled: !!id,
    queryFn: async () =>
      await unwrapAs<CrmRow | null>(
        dyn(db)
          .from(CRM_OBJECTS[object].table)
          .select("*")
          .eq("id", id ?? "")
          .maybeSingle(),
      ),
  });
}

function invalidateRecords(qc: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ["crm", "list"] }),
    qc.invalidateQueries({ queryKey: ["crm", "record"] }),
    qc.invalidateQueries({ queryKey: ["crm", "related"] }),
    qc.invalidateQueries({ queryKey: ["crm", "timeline"] }),
    qc.invalidateQueries({ queryKey: ["crm", "lookup"] }),
    qc.invalidateQueries({ queryKey: crmKeys.dashboard }),
    qc.invalidateQueries({ queryKey: ["crm", "my-tasks"] }),
  ]);
}

/** Insert or update a record. `custom` values merge into custom_fields. */
export function useSaveRecord(object: CrmObjectKey) {
  const db = useCrmDb();
  const qc = useQueryClient();
  const status = useWorkspaceStatus();
  return useMutation({
    mutationFn: async (input: {
      id?: string;
      values: Record<string, unknown>;
      custom?: Record<string, unknown>;
      previousCustom?: Record<string, unknown>;
    }) => {
      const table = CRM_OBJECTS[object].table;
      const row: Record<string, unknown> = { ...input.values };
      if (input.custom && Object.keys(input.custom).length > 0) {
        row.custom_fields = {
          ...(input.previousCustom ?? {}),
          ...input.custom,
        };
      }
      if (input.id) {
        return unwrapAs<CrmRow>(
          dyn(db)
            .from(table)
            .update(row)
            .eq("id", input.id)
            .select("*")
            .single(),
        );
      }
      row.scope_id = status.data?.workspace;
      return unwrapAs<CrmRow>(
        dyn(db).from(table).insert(row).select("*").single(),
      );
    },
    onSuccess: () => invalidateRecords(qc),
  });
}

/** Soft delete (Recycle Bin). */
export function useDeleteRecords(object: CrmObjectKey) {
  const db = useCrmDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      await unwrap(
        dyn(db)
          .from(CRM_OBJECTS[object].table)
          .update({ deleted_at: new Date().toISOString() })
          .in("id", ids),
      );
    },
    onSuccess: () => invalidateRecords(qc),
  });
}

export function useMarkViewed() {
  const db = useCrmDb();
  const scope = useScopeId();
  return useMutation({
    mutationFn: async (input: { object: CrmObjectKey; id: string }) => {
      if (!scope) return;
      await db.rpc("mod_crm_mark_viewed", {
        _scope: scope,
        _object: input.object,
        _id: input.id,
      });
    },
  });
}

export function useSetOwner(object: CrmObjectKey) {
  const db = useCrmDb();
  const qc = useQueryClient();
  const scope = useScopeId();
  return useMutation({
    mutationFn: (input: { ids: string[]; owner: string }) =>
      unwrap(
        db.rpc("mod_crm_set_owner", {
          _scope: scope ?? "",
          _object: object,
          _ids: input.ids,
          _owner: input.owner,
        }),
      ),
    onSuccess: () => invalidateRecords(qc),
  });
}

export function useBulkUpdate(object: CrmObjectKey) {
  const db = useCrmDb();
  const qc = useQueryClient();
  const scope = useScopeId();
  return useMutation({
    mutationFn: (input: { ids: string[]; field: string; value: string }) =>
      unwrap(
        db.rpc("mod_crm_bulk_update", {
          _scope: scope ?? "",
          _object: object,
          _ids: input.ids,
          _field: input.field,
          _value: input.value,
        }),
      ),
    onSuccess: () => invalidateRecords(qc),
  });
}

/** Display titles for lookup ids (one round trip per object). */
export function useLookupTitles(
  object: CrmObjectKey,
  ids: readonly (string | null | undefined)[],
) {
  const db = useCrmDb();
  const unique = useMemo(
    () =>
      [
        ...new Set(ids.filter((v): v is string => typeof v === "string")),
      ].sort(),
    [ids],
  );
  const def = CRM_OBJECTS[object];
  const scope = useScopeId();
  const q = useQuery({
    queryKey: [...crmKeys.lookup(object), "titles", unique, scope],
    enabled: unique.length > 0 && !!scope,
    staleTime: 60_000,
    queryFn: async () =>
      (await unwrap(
        dyn(db)
          .from(def.table)
          .select(`id, ${def.titleField}`)
          .eq("scope_id", scope ?? "")
          .in("id", unique),
      )) as unknown as CrmRow[],
  });
  return useMemo(
    () => new Map((q.data ?? []).map((r) => [r.id, str(r[def.titleField])])),
    [q.data, def.titleField],
  );
}

/** Typeahead for lookup comboboxes. */
export function useLookupSearch(
  object: CrmObjectKey,
  q: string,
  enabled = true,
) {
  const db = useCrmDb();
  const def = CRM_OBJECTS[object];
  const scope = useScopeId();
  return useQuery({
    queryKey: [...crmKeys.lookup(object), "search", q, scope],
    enabled: enabled && !!scope,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let qb = dyn(db)
        .from(def.table)
        .select(`id, ${def.titleField}, ${def.subtitleFields.join(", ")}`)
        .eq("scope_id", scope ?? "")
        .is("deleted_at", null)
        .order(def.titleField)
        .limit(8);
      const term = q.replace(/[,()*\\"%]/g, " ").trim();
      if (term) qb = qb.ilike(def.titleField, `%${term}%`);
      return (await unwrap(qb)) as unknown as CrmRow[];
    },
  });
}

/** Child records pointing at a parent (e.g. an account's contacts). */
export function useRelatedList(
  child: CrmObjectKey,
  column: string,
  parentId: string,
  opts: {
    limit?: number;
    order?: string;
    asc?: boolean;
    extra?: (q: never) => never;
  } = {},
) {
  const db = useCrmDb();
  return useQuery({
    queryKey: [
      ...crmKeys.related(child),
      column,
      parentId,
      opts.limit,
      opts.order,
    ],
    enabled: !!parentId,
    queryFn: async () => {
      const { data, error, count } = await dyn(db)
        .from(CRM_OBJECTS[child].table)
        .select("*", { count: "exact" })
        .eq(column, parentId)
        .is("deleted_at", null)
        .order(opts.order ?? "created_at", { ascending: opts.asc ?? false })
        .limit(opts.limit ?? 5);
      if (error) throw new Error(error.message);
      return { rows: data as CrmRow[], count: count ?? 0 };
    },
  });
}

// ---------------------------------------------------------------------------
// Activity, associations, RPC-backed views
// ---------------------------------------------------------------------------

export interface TimelineItem {
  kind: string;
  id: string;
  occurred_at: string;
  title: string | null;
  body: string | null;
  actor_id: string | null;
  status: string | null;
  meta: Record<string, unknown>;
}

export function useTimeline(object: CrmObjectKey, id: string, limit = 50) {
  const db = useCrmDb();
  return useQuery({
    queryKey: [...crmKeys.timeline(object, id), limit],
    enabled: !!id,
    queryFn: async () =>
      (await unwrap(
        db.rpc("mod_crm_timeline", { _object: object, _id: id, _limit: limit }),
      )) as unknown as TimelineItem[],
  });
}

// ---------------------------------------------------------------------------
// Case comments (the Case Feed; published comments are visible to the
// customer in the client portal)
// ---------------------------------------------------------------------------

export interface CaseComment {
  id: string;
  case_id: string;
  comment_body: string;
  is_published: boolean;
  origin: "crm" | "portal" | "email" | "sync" | "api";
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export function useCaseComments(caseId: string) {
  const db = useCrmDb();
  return useQuery({
    queryKey: crmKeys.caseComments(caseId),
    enabled: !!caseId,
    // The customer may reply from the portal or by email while staff watch.
    refetchInterval: 30_000,
    queryFn: async () =>
      (await unwrap(
        db
          .from("mod_crm_case_comments")
          .select(
            "id, case_id, comment_body, is_published, origin, created_by, created_at, updated_at",
          )
          .eq("case_id", caseId)
          .is("deleted_at", null)
          .order("created_at", { ascending: true }),
      )) as CaseComment[],
  });
}

export function useAddCaseComment(caseId: string) {
  const db = useCrmDb();
  const qc = useQueryClient();
  const scope = useScopeId();
  return useMutation({
    mutationFn: async (input: { body: string; publish: boolean }) => {
      if (!scope) throw new Error("No CRM selected");
      await unwrap(
        db.from("mod_crm_case_comments").insert({
          scope_id: scope,
          case_id: caseId,
          comment_body: input.body,
          is_published: input.publish,
        }),
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: crmKeys.caseComments(caseId) });
      void qc.invalidateQueries({ queryKey: crmKeys.timeline("case", caseId) });
    },
  });
}

export function useUpdateCaseComment(caseId: string) {
  const db = useCrmDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      is_published?: boolean;
      comment_body?: string;
      deleted?: boolean;
    }) => {
      const values: {
        is_published?: boolean;
        comment_body?: string;
      } = {};
      if (input.is_published !== undefined)
        values.is_published = input.is_published;
      if (input.comment_body !== undefined)
        values.comment_body = input.comment_body;
      if (Object.keys(values).length > 0) {
        await unwrap(
          db.from("mod_crm_case_comments").update(values).eq("id", input.id),
        );
      }
      // RLS hides deleted comments, so a plain update setting deleted_at
      // fails; the RPC checks author/manager/admin itself (013).
      if (input.deleted) {
        await unwrap(
          db.rpc("mod_crm_delete_case_comment", { _comment: input.id }),
        );
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: crmKeys.caseComments(caseId) });
      void qc.invalidateQueries({ queryKey: crmKeys.timeline("case", caseId) });
    },
  });
}

// ---------------------------------------------------------------------------
// Record links: actions other modules add to record pages
// (mod_crm_record_links; e.g. the client portal's "Portal access")
// ---------------------------------------------------------------------------

export interface RecordLink {
  id: string;
  module: string;
  object: CrmObjectKey;
  label: string;
  href_template: string;
  icon: string | null;
  sort_order: number;
}

export function useRecordLinks(object: CrmObjectKey) {
  const db = useCrmDb();
  const q = useQuery({
    queryKey: crmKeys.recordLinks,
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await unwrap(
        db
          .from("mod_crm_record_links")
          .select("id, module, object, label, href_template, icon, sort_order")
          .order("sort_order"),
      )) as RecordLink[],
  });
  return useMemo(
    () => (q.data ?? []).filter((l) => l.object === object),
    [q.data, object],
  );
}

/** Fills a record link's {id}/{object} placeholders (app paths only). */
export function recordLinkHref(
  link: Pick<RecordLink, "href_template">,
  object: CrmObjectKey,
  id: string,
): string | null {
  const href = link.href_template
    .replaceAll("{id}", encodeURIComponent(id))
    .replaceAll("{object}", encodeURIComponent(object));
  return /^\/[^/\\]/.test(href) ? href : null;
}

export interface Association {
  id: string;
  from_object: CrmObjectKey;
  from_id: string;
  to_object: CrmObjectKey;
  to_id: string;
  label: string;
  is_primary: boolean;
  source: string;
}

/** Associations touching a record, normalised so `other*` is the far end. */
export function useAssociations(object: CrmObjectKey, id: string) {
  const db = useCrmDb();
  return useQuery({
    queryKey: [...crmKeys.associations, object, id],
    enabled: !!id,
    queryFn: async () => {
      const rows = (await unwrap(
        db
          .from("mod_crm_associations")
          .select("*")
          .or(
            `and(from_object.eq.${object},from_id.eq.${id}),and(to_object.eq.${object},to_id.eq.${id})`,
          ),
      )) as unknown as Association[];
      return rows.map((a) => {
        const forward = a.from_object === object && a.from_id === id;
        return {
          ...a,
          otherObject: forward ? a.to_object : a.from_object,
          otherId: forward ? a.to_id : a.from_id,
        };
      });
    },
  });
}

export function useAddAssociation() {
  const db = useCrmDb();
  const qc = useQueryClient();
  const status = useWorkspaceStatus();
  return useMutation({
    mutationFn: async (a: {
      from_object: CrmObjectKey;
      from_id: string;
      to_object: CrmObjectKey;
      to_id: string;
      label: string;
    }) => {
      await unwrap(
        db
          .from("mod_crm_associations")
          .insert({ ...a, scope_id: status.data?.workspace ?? "" }),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: crmKeys.associations }),
  });
}

export function useRemoveAssociation() {
  const db = useCrmDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await unwrap(db.from("mod_crm_associations").delete().eq("id", id));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: crmKeys.associations }),
  });
}

export interface DashboardData {
  quarter: { start: string; end: string; target: number | null; won: number };
  customers: { value: number; previous: number };
  signups: { value: number; previous: number };
  open_deals: { value: number; previous: number };
  revenue_won: { value: number; previous: number };
  pipeline: {
    stage: string;
    label: string;
    tone: string;
    sort_order: number;
    is_closed: boolean;
    is_won: boolean;
    deals: number;
    amount: number;
    expected: number;
  }[];
  leads_by_source: { source: string; n: number }[];
  tasks: { overdue: number; today: number; week: number };
  closing_this_week: number;
}

export function useDashboard(range: { from: string; to: string }) {
  const db = useCrmDb();
  const status = useWorkspaceStatus();
  return useQuery({
    queryKey: [...crmKeys.dashboard, range, status.data?.workspace],
    enabled: !!status.data?.role,
    queryFn: async () =>
      (await unwrap(
        db.rpc("mod_crm_dashboard", {
          _scope: status.data?.workspace ?? "",
          _from: range.from,
          _to: range.to,
        }),
      )) as unknown as DashboardData | null,
  });
}

export interface SearchHit {
  object: CrmObjectKey;
  id: string;
  title: string;
  subtitle: string | null;
  badge: string | null;
  score: number;
}

export function useGlobalSearch(q: string) {
  const db = useCrmDb();
  const scope = useScopeId();
  const term = q.trim();
  return useQuery({
    queryKey: ["crm", "search", term, scope],
    enabled: term.length >= 2 && !!scope,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (await unwrap(
        db.rpc("mod_crm_search", {
          _scope: scope ?? "",
          _q: term,
          _limit: 5,
        }),
      )) as unknown as SearchHit[],
  });
}

export function useConvertLead() {
  const db = useCrmDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      lead: string;
      accountId?: string | null;
      accountName?: string;
      contactId?: string | null;
      createOpportunity: boolean;
      opportunityName?: string;
      owner?: string | null;
      status?: string | null;
    }) =>
      (await unwrap(
        db.rpc("mod_crm_convert_lead", {
          _lead: input.lead,
          _account_id: input.accountId ?? undefined,
          _account_name: input.accountName,
          _contact_id: input.contactId ?? undefined,
          _create_opportunity: input.createOpportunity,
          _opportunity_name: input.opportunityName,
          _owner: input.owner ?? undefined,
          _converted_status: input.status ?? undefined,
        }),
      )) as unknown as {
        account_id: string;
        contact_id: string;
        opportunity_id: string | null;
      },
    onSuccess: () => invalidateRecords(qc),
  });
}

/** The signed-in member's open tasks (home "My tasks" card). */
export function useMyTasks(limit = 5) {
  const db = useCrmDb();
  const userId = useUserId();
  const scope = useScopeId();
  return useQuery({
    queryKey: ["crm", "my-tasks", userId, limit, scope],
    enabled: !!userId && !!scope,
    queryFn: () =>
      unwrap(
        db
          .from("mod_crm_tasks")
          .select("*")
          .eq("scope_id", scope ?? "")
          .eq("owner_id", userId ?? "")
          .is("deleted_at", null)
          .order("is_closed")
          .order("activity_date", { ascending: true, nullsFirst: false })
          .limit(limit),
      ),
  });
}

export function useCompleteTask() {
  const db = useCrmDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; done: boolean }) => {
      await unwrap(
        db
          .from("mod_crm_tasks")
          .update({ status: input.done ? "Completed" : "Not Started" })
          .eq("id", input.id),
      );
    },
    onSuccess: () => invalidateRecords(qc),
  });
}

export function useLoadSampleData() {
  const db = useCrmDb();
  const qc = useQueryClient();
  const scope = useScopeId();
  return useMutation({
    mutationFn: () =>
      unwrap(db.rpc("mod_crm_load_sample_data", { _scope: scope ?? "" })),
    onSuccess: () => invalidateRecords(qc),
  });
}

export type { Json };

/** The site-wide CRM access setting (staff only / everyone). */
export function useCrmAccess() {
  const db = useCrmDb();
  return useQuery({
    queryKey: [...crmKeys.all, "access"],
    queryFn: async (): Promise<CrmAccess> => {
      const { data, error } = await dyn(db)
        .from("mod_crm_site")
        .select("access")
        .maybeSingle();
      if (error) throw error;
      return (data?.access as CrmAccess | undefined) ?? "staff";
    },
  });
}

/** Staff: change who may use the CRM. */
export function useSetCrmAccess() {
  const db = useCrmDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (access: CrmAccess) =>
      unwrap(db.rpc("mod_crm_set_access", { _access: access })),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmKeys.all }),
  });
}
