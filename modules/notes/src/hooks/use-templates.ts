"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Database, Json } from "@acme/api";
import { useSession, useSupabase } from "@acme/api";

import type { CreateTemplateInput, NoteTemplate } from "../validators/template";

type TemplateUpdate =
  Database["public"]["Tables"]["mod_notes_templates"]["Update"];

export const notesTemplateKeys = {
  all: ["mod-notes", "templates"] as const,
  list: (workspaceId: string | undefined) =>
    [...notesTemplateKeys.all, workspaceId] as const,
  detail: (id: string | undefined) =>
    [...notesTemplateKeys.all, "detail", id] as const,
};

export function useNotesTemplates(workspaceId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesTemplateKeys.list(workspaceId),
    enabled: !!user && !!workspaceId,
    queryFn: async (): Promise<NoteTemplate[]> => {
      if (!workspaceId) throw new Error("Missing workspace id");
      const { data, error } = await supabase
        .from("mod_notes_templates")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as NoteTemplate[];
    },
  });
}

export function useCreateTemplate() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateTemplateInput) => {
      if (!user) throw new Error("Not authenticated");
      const { data: maxPos } = await supabase
        .from("mod_notes_templates")
        .select("position")
        .eq("workspace_id", input.workspaceId)
        .order("position", { ascending: false })
        .limit(1)
        .maybeSingle();
      const { data, error } = await supabase
        .from("mod_notes_templates")
        .insert({
          workspace_id: input.workspaceId,
          name: input.name,
          icon: input.icon ?? null,
          content: (input.content ?? [
            { type: "p", children: [{ text: "" }] },
          ]) as unknown as Json,
          is_default: input.isDefault ?? false,
          position: (maxPos?.position ?? -1) + 1,
          created_by: user.id,
        })
        .select("*")
        .single();
      if (error) throw error;
      return data as NoteTemplate;
    },
    onSuccess: (row) => {
      void qc.invalidateQueries({
        queryKey: notesTemplateKeys.list(row.workspace_id),
      });
    },
  });
}

export function useSetDefaultTemplate() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      workspaceId: string;
      templateId: string | null;
    }) => {
      if (input.templateId) {
        const { error } = await supabase
          .from("mod_notes_templates")
          .update({ is_default: true })
          .eq("id", input.templateId)
          .eq("workspace_id", input.workspaceId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("mod_notes_templates")
          .update({ is_default: false })
          .eq("workspace_id", input.workspaceId)
          .eq("is_default", true);
        if (error) throw error;
      }
    },
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({
        queryKey: notesTemplateKeys.list(vars.workspaceId),
      });
    },
  });
}

export function useDeleteTemplate() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; workspaceId: string }) => {
      const { error } = await supabase
        .from("mod_notes_templates")
        .delete()
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({
        queryKey: notesTemplateKeys.list(vars.workspaceId),
      });
    },
  });
}

export function useTemplate(id: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesTemplateKeys.detail(id),
    enabled: !!user && !!id,
    queryFn: async (): Promise<NoteTemplate | null> => {
      if (!id) throw new Error("Missing template id");
      const { data, error } = await supabase
        .from("mod_notes_templates")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data as NoteTemplate | null;
    },
  });
}

export function useUpdateTemplate() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      workspaceId: string;
      name?: string;
      icon?: string | null;
      content?: NoteTemplate["content"];
    }) => {
      const patch: TemplateUpdate = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.icon !== undefined) patch.icon = input.icon;
      if (input.content !== undefined) {
        patch.content = input.content as unknown as Json;
      }
      const { data, error } = await supabase
        .from("mod_notes_templates")
        .update(patch)
        .eq("id", input.id)
        .select("*")
        .single();
      if (error) throw error;
      return data as NoteTemplate;
    },
    onSuccess: (row) => {
      void qc.invalidateQueries({
        queryKey: notesTemplateKeys.list(row.workspace_id),
      });
      void qc.setQueryData(notesTemplateKeys.detail(row.id), row);
    },
  });
}

export function useRenameTemplate() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      workspaceId: string;
      name: string;
      icon?: string | null;
    }) => {
      const { error } = await supabase
        .from("mod_notes_templates")
        .update({
          name: input.name,
          ...(input.icon !== undefined ? { icon: input.icon } : {}),
        })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({
        queryKey: notesTemplateKeys.list(vars.workspaceId),
      });
    },
  });
}
