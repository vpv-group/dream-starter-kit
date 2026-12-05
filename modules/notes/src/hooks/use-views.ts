"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Database, Json } from "@acme/api";
import { useSession, useSupabase } from "@acme/api";

import type {
  CreateNoteViewInput,
  NoteView,
  ViewConfig,
} from "../validators/view";
import { DEFAULT_SEED_VIEWS } from "../validators/view";

type ViewUpdate = Database["public"]["Tables"]["mod_notes_views"]["Update"];
import { notesKeys } from "./use-workspace";

export const notesViewKeys = {
  all: [...notesKeys.all, "views"] as const,
  list: (workspaceId: string | undefined) =>
    [...notesViewKeys.all, workspaceId] as const,
};

const CLIENT_SEED_PREFIX = "00000000-0000-4000-8000-00000000000";

function withClientSeed(
  workspaceId: string,
  rows: NoteView[] | undefined,
): NoteView[] {
  if (rows && rows.length > 0) return rows;
  const now = new Date().toISOString();
  return DEFAULT_SEED_VIEWS.map((seed, i) => ({
    id: `${CLIENT_SEED_PREFIX}${i + 1}`,
    workspace_id: workspaceId,
    name: seed.name,
    icon: seed.icon ?? null,
    layout: seed.layout,
    config: seed.config,
    position: seed.position,
    created_at: now,
    updated_at: now,
  }));
}

export function useViews(workspaceId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesViewKeys.list(workspaceId),
    enabled: !!user && !!workspaceId,
    queryFn: async (): Promise<NoteView[]> => {
      if (!workspaceId) return [];
      const { data, error } = await supabase
        .from("mod_notes_views")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("position", { ascending: true });
      if (error) {
        const msg = error.message;
        if (
          error.code === "42P01" ||
          error.code === "PGRST205" ||
          msg.includes("mod_notes_views")
        ) {
          return withClientSeed(workspaceId, []);
        }
        throw error;
      }
      return withClientSeed(workspaceId, data as NoteView[]);
    },
  });
}

export function useCreateView() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateNoteViewInput) => {
      const { data: existing, error: posErr } = await supabase
        .from("mod_notes_views")
        .select("position")
        .eq("workspace_id", input.workspaceId)
        .order("position", { ascending: false })
        .limit(1);
      if (posErr) throw posErr;
      const top = existing[0] as { position: number } | undefined;
      const nextPos = input.position ?? (top?.position ?? -1) + 1;

      const { data, error } = await supabase
        .from("mod_notes_views")
        .insert({
          workspace_id: input.workspaceId,
          name: input.name,
          icon: input.icon ?? null,
          layout: input.layout,
          config: (input.config ?? {}) as unknown as Json,
          position: nextPos,
        })
        .select("*")
        .single();
      if (error) throw error;
      return data as NoteView;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesViewKeys.all });
    },
  });
}

export function useUpdateView() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      name?: string;
      icon?: string | null;
      layout?: NoteView["layout"];
      config?: ViewConfig;
      position?: number;
    }) => {
      const patch: ViewUpdate = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.icon !== undefined) patch.icon = input.icon;
      if (input.layout !== undefined) patch.layout = input.layout;
      if (input.config !== undefined) {
        patch.config = input.config as unknown as Json;
      }
      if (input.position !== undefined) patch.position = input.position;
      const { data, error } = await supabase
        .from("mod_notes_views")
        .update(patch)
        .eq("id", input.id)
        .select("*")
        .single();
      if (error) throw error;
      return data as NoteView;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesViewKeys.all });
    },
  });
}

export function useDeleteView() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("mod_notes_views")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesViewKeys.all });
    },
  });
}

export function useReorderViews() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orderedIds: string[]) => {
      await Promise.all(
        orderedIds.map((id, position) =>
          supabase
            .from("mod_notes_views")
            .update({ position })
            .eq("id", id)
            .then(({ error }) => {
              if (error) throw error;
            }),
        ),
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesViewKeys.all });
    },
  });
}