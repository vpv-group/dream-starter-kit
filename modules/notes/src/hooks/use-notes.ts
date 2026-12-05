"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import type { CreateNoteInput, Note, NoteVisibility } from "../validators/note";
import { notesKeys } from "./use-workspace";

export const notesItemKeys = {
  all: [...notesKeys.all, "items"] as const,
  list: (workspaceId: string | undefined, folderId: string | null) =>
    [...notesItemKeys.all, workspaceId, folderId] as const,
  detail: (id: string | undefined) =>
    [...notesItemKeys.all, "detail", id] as const,
};

export function useNotes(
  workspaceId: string | undefined,
  folderId: string | null = null,
) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesItemKeys.list(workspaceId, folderId),
    enabled: !!user && !!workspaceId,
    queryFn: async (): Promise<Note[]> => {
      let q = supabase
        .from("mod_notes_items")
        .select("*")
        .eq("workspace_id", workspaceId!)
        .order("updated_at", { ascending: false });
      q = folderId ? q.eq("folder_id", folderId) : q.is("folder_id", null);
      const { data, error } = await q;
      if (error) throw error;
      return data as Note[];
    },
  });
}

export function useNote(id: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesItemKeys.detail(id),
    enabled: !!user && !!id,
    queryFn: async (): Promise<Note | null> => {
      const { data, error } = await supabase
        .from("mod_notes_items")
        .select("*")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data as Note | null;
    },
  });
}

export function useCreateNote() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateNoteInput) => {
      if (!user) throw new Error("Not authenticated");
      let content = input.content;
      let icon = input.icon ?? null;
      let title = input.title?.trim() || "Untitled";

      if (input.templateId) {
        const { data: tpl, error: tplErr } = await supabase
          .from("mod_notes_templates")
          .select("*")
          .eq("id", input.templateId)
          .single();
        if (tplErr) throw tplErr;
        content = (tpl.content as Note["content"]) ?? content;
        icon = icon ?? tpl.icon;
        if (!input.title) title = tpl.name;
      }

      const { data, error } = await supabase
        .from("mod_notes_items")
        .insert({
          workspace_id: input.workspaceId,
          folder_id: input.folderId ?? null,
          created_by: user.id,
          title,
          content: content ?? [{ type: "p", children: [{ text: "" }] }],
          icon,
          visibility: input.visibility,
          template_id: input.templateId ?? null,
        })
        .select("*")
        .single();
      if (error) throw error;
      return data as Note;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesItemKeys.all });
    },
  });
}

export type NoteNotifyLevel = "all" | "mentions" | "important" | "none";

export function useUpdateNote() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      title?: string;
      content?: Note["content"];
      icon?: string | null;
      visibility?: NoteVisibility;
      folderId?: string | null;
      notifyLevel?: NoteNotifyLevel;
    }) => {
      const patch: Record<string, unknown> = {};
      if (input.title !== undefined) patch.title = input.title;
      if (input.content !== undefined) patch.content = input.content;
      if (input.icon !== undefined) patch.icon = input.icon;
      if (input.visibility !== undefined) patch.visibility = input.visibility;
      if (input.folderId !== undefined) patch.folder_id = input.folderId;
      if (input.notifyLevel !== undefined) {
        patch.notify_level = input.notifyLevel;
      }
      const { data, error } = await supabase
        .from("mod_notes_items")
        .update(patch)
        .eq("id", input.id)
        .select("*")
        .single();
      if (error) {
        if (
          input.notifyLevel !== undefined &&
          (error.code === "42703" ||
            error.code === "PGRST204" ||
            /notify_level/.test(error.message ?? ""))
        ) {
          delete patch.notify_level;
          const retry = await supabase
            .from("mod_notes_items")
            .update(patch)
            .eq("id", input.id)
            .select("*")
            .single();
          if (retry.error) throw retry.error;
          return retry.data as Note;
        }
        throw error;
      }
      return data as Note;
    },
    onSuccess: (row) => {
      void qc.invalidateQueries({ queryKey: notesItemKeys.all });
      void qc.setQueryData(notesItemKeys.detail(row.id), row);
    },
  });
}

export function useDeleteNote() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("mod_notes_items")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notesItemKeys.all });
    },
  });
}
