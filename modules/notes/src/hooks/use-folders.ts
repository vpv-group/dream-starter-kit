"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import type { CreateFolderInput } from "../validators/folder";
import { createFolderInputSchema } from "../validators/folder";
import { notesKeys } from "./use-workspace";

export interface NotesFolder {
  id: string;
  workspace_id: string;
  parent_id: string | null;
  name: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export const notesFolderKeys = {
  all: [...notesKeys.all, "folders"] as const,
  list: (workspaceId: string | undefined, parentId: string | null) =>
    [...notesFolderKeys.all, workspaceId, parentId] as const,
  allInWorkspace: (workspaceId: string | undefined) =>
    [...notesFolderKeys.all, "all", workspaceId] as const,
};

export function useFolders(
  workspaceId: string | undefined,
  parentId: string | null = null,
) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesFolderKeys.list(workspaceId, parentId),
    enabled: !!user && !!workspaceId,
    queryFn: async (): Promise<NotesFolder[]> => {
      if (!workspaceId) throw new Error("Missing workspace id");
      let q = supabase
        .from("mod_notes_folders")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true });
      q = parentId ? q.eq("parent_id", parentId) : q.is("parent_id", null);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

/** Flat list of every folder in the workspace (Move to / sidebar). */
export function useAllFolders(workspaceId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesFolderKeys.allInWorkspace(workspaceId),
    enabled: !!user && !!workspaceId,
    queryFn: async (): Promise<NotesFolder[]> => {
      if (!workspaceId) return [];
      const { data, error } = await supabase
        .from("mod_notes_folders")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true });
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateFolder() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (raw: CreateFolderInput) => {
      if (!user) throw new Error("Not authenticated");
      const input = createFolderInputSchema.parse(raw);
      const { data, error } = await supabase
        .from("mod_notes_folders")
        .insert({
          workspace_id: input.workspaceId,
          parent_id: input.parentId ?? null,
          name: input.name,
          created_by: user.id,
        })
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesFolderKeys.all });
    },
  });
}

export function useRenameFolder() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; name: string }) => {
      const { error } = await supabase
        .from("mod_notes_folders")
        .update({ name: input.name.trim() })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesFolderKeys.all });
    },
  });
}

export function useDeleteFolder() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("mod_notes_folders")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesFolderKeys.all });
    },
  });
}
