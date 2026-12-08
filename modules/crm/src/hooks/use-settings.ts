"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Database } from "../db/database.types";
import type { CrmObjectKey } from "../registry";
import type { CrmRow } from "./use-crm";
import { CRM_OBJECTS } from "../registry";
import {
  crmKeys,
  messageOf,
  useCrmDb,
  useScopeId,
  useWorkspaceStatus,
} from "./use-crm";

type Tables = Database["public"]["Tables"];
export type PicklistInsert = Tables["mod_crm_picklist_values"]["Insert"];
export type PicklistUpdate = Tables["mod_crm_picklist_values"]["Update"];
export type FieldDefinition = Tables["mod_crm_field_definitions"]["Row"];
export type FieldDefinitionInsert =
  Tables["mod_crm_field_definitions"]["Insert"];

async function run<R extends { error: unknown }>(
  p: PromiseLike<R>,
): Promise<R> {
  const r = await p;
  if (r.error) throw new Error(messageOf(r.error));
  return r;
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: crmKeys.all });
}

/** Set a member's CRM role override (null = default from their workspace role). */
export function useSetMember() {
  const db = useCrmDb();
  const invalidate = useInvalidate();
  const scope = useScopeId();
  return useMutation({
    mutationFn: (input: {
      userId: string;
      role?: string | null;
      syncMailbox?: boolean;
    }) =>
      run(
        db.rpc("mod_crm_set_member", {
          _scope: scope ?? "",
          _user: input.userId,
          _role: input.role ?? undefined,
          _sync_mailbox: input.syncMailbox,
        }),
      ),
    onSuccess: invalidate,
  });
}

export function useSavePicklistValue() {
  const db = useCrmDb();
  const invalidate = useInvalidate();
  const status = useWorkspaceStatus();
  return useMutation({
    mutationFn: async (input: { id?: string; values: PicklistUpdate }) => {
      if (input.id) {
        await run(
          db
            .from("mod_crm_picklist_values")
            .update(input.values)
            .eq("id", input.id),
        );
      } else {
        await run(
          db.from("mod_crm_picklist_values").insert({
            ...(input.values as PicklistInsert),
            scope_id: status.data?.workspace ?? "",
          }),
        );
      }
    },
    onSuccess: invalidate,
  });
}

export function useReorderPicklist() {
  const db = useCrmDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      await Promise.all(
        ids.map((id, i) =>
          run(
            db
              .from("mod_crm_picklist_values")
              .update({ sort_order: i + 1 })
              .eq("id", id),
          ),
        ),
      );
    },
    onSuccess: invalidate,
  });
}

export function useSaveFieldDefinition() {
  const db = useCrmDb();
  const invalidate = useInvalidate();
  const status = useWorkspaceStatus();
  return useMutation({
    mutationFn: async (input: {
      id?: string;
      values: Partial<FieldDefinitionInsert>;
    }) => {
      if (input.id) {
        await run(
          db
            .from("mod_crm_field_definitions")
            .update(input.values)
            .eq("id", input.id),
        );
      } else {
        await run(
          db.from("mod_crm_field_definitions").insert({
            ...(input.values as FieldDefinitionInsert),
            scope_id: status.data?.workspace ?? "",
          }),
        );
      }
    },
    onSuccess: invalidate,
  });
}

const BIN_OBJECTS: CrmObjectKey[] = [
  "account",
  "contact",
  "lead",
  "opportunity",
  "case",
  "task",
  "event",
  "note",
];

export interface BinItem {
  object: CrmObjectKey;
  id: string;
  title: string;
  deleted_at: string;
  owner_id: string | null;
}

/** Soft-deleted records the caller can see (owners: theirs; admins/managers: all). */
export function useRecycleBin() {
  const db = useCrmDb() as unknown as SupabaseClient;
  const scope = useScopeId();
  return useQuery({
    queryKey: ["crm", "recycle-bin", scope],
    enabled: !!scope,
    queryFn: async () => {
      const lists = await Promise.all(
        BIN_OBJECTS.map(async (object) => {
          const def = CRM_OBJECTS[object];
          const { data, error } = await db
            .from(def.table)
            .select(`id, ${def.titleField}, deleted_at, owner_id`)
            .eq("scope_id", scope ?? "")
            .not("deleted_at", "is", null)
            .order("deleted_at", { ascending: false })
            .limit(200);
          if (error) throw new Error(error.message);
          return (data as unknown as CrmRow[]).map<BinItem>((r) => ({
            object,
            id: r.id,
            title:
              typeof r[def.titleField] === "string"
                ? (r[def.titleField] as string)
                : def.label,
            deleted_at: r.deleted_at as string,
            owner_id: (r.owner_id as string | null) ?? null,
          }));
        }),
      );
      return lists
        .flat()
        .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
    },
  });
}

export function useRestoreOrPurge() {
  const db = useCrmDb() as unknown as SupabaseClient;
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: {
      item: BinItem;
      action: "restore" | "purge";
    }) => {
      const table = CRM_OBJECTS[input.item.object].table;
      const q =
        input.action === "restore"
          ? db.from(table).update({ deleted_at: null }).eq("id", input.item.id)
          : db.from(table).delete().eq("id", input.item.id);
      await run(q);
    },
    onSuccess: invalidate,
  });
}

/** Admin data tools: backfill sign-ups, remove sample data, retention purge. */
export function useDataTool() {
  const db = useCrmDb();
  const invalidate = useInvalidate();
  const scope = useScopeId() ?? "";
  return useMutation({
    mutationFn: async (
      tool: "backfill" | "remove_sample" | "purge" | "refresh_billing",
    ) => {
      switch (tool) {
        case "backfill":
          return (await run(db.rpc("mod_crm_backfill_signups"))).data;
        case "remove_sample":
          return (
            await run(db.rpc("mod_crm_remove_sample_data", { _scope: scope }))
          ).data;
        case "purge":
          return (await run(db.rpc("mod_crm_purge", { _scope: scope }))).data;
        case "refresh_billing":
          return (
            await run(db.rpc("mod_crm_refresh_billing", { _scope: scope }))
          ).data;
      }
    },
    onSuccess: invalidate,
  });
}

export function useAuditLog(limit = 100) {
  const db = useCrmDb();
  const scope = useScopeId();
  return useQuery({
    queryKey: ["crm", "audit", limit, scope],
    enabled: !!scope,
    queryFn: async () =>
      (
        await run(
          db
            .from("mod_crm_audit_log")
            .select("*")
            .eq("scope_id", scope ?? "")
            .order("created_at", { ascending: false })
            .limit(limit),
        )
      ).data ?? [],
  });
}
