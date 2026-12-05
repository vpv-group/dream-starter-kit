"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Database, Json } from "@acme/api";
import { useSession, useSupabase } from "@acme/api";

import type {
  CreateNoteInput,
  Note,
  NoteAppearance,
  NoteNotifyLevel,
  NotePriority,
  NoteStatus,
  NoteVisibility,
} from "../validators/note";
import { notesKeys } from "./use-workspace";

type NoteItemInsert = Database["public"]["Tables"]["mod_notes_items"]["Insert"];
type NoteItemUpdate = Database["public"]["Tables"]["mod_notes_items"]["Update"];

export const notesItemKeys = {
  all: [...notesKeys.all, "items"] as const,
  list: (workspaceId: string | undefined, folderId: string | null) =>
    [...notesItemKeys.all, workspaceId, folderId] as const,
  allInWorkspace: (workspaceId: string | undefined) =>
    [...notesItemKeys.all, "all", workspaceId] as const,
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
      if (!workspaceId) return [];
      let q = supabase
        .from("mod_notes_items")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false });
      q = folderId ? q.eq("folder_id", folderId) : q.is("folder_id", null);
      const { data, error } = await q;
      if (error) throw error;
      return data as Note[];
    },
  });
}

/** All notes in a workspace (any folder), for database views. */
export function useAllNotes(workspaceId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesItemKeys.allInWorkspace(workspaceId),
    enabled: !!user && !!workspaceId,
    queryFn: async (): Promise<Note[]> => {
      if (!workspaceId) return [];
      const { data, error } = await supabase
        .from("mod_notes_items")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false });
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
      if (!id) return null;
      const { data, error } = await supabase
        .from("mod_notes_items")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data as Note | null;
    },
  });
}

const SOFT_FAIL_COLUMNS = [
  "notify_level",
  "status",
  "priority",
  "due_at",
  "start_at",
  "cover_url",
  "place",
  "tags",
  "link_url",
  "locked_by",
  "locked_at",
] as const;

function isUnknownColumnError(
  error: { code?: string; message?: string },
  column: string,
) {
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    new RegExp(column).test(error.message ?? "")
  );
}

async function updateNoteRow(
  supabase: ReturnType<typeof useSupabase>,
  id: string,
  patch: NoteItemUpdate,
): Promise<Note> {
  const working: NoteItemUpdate = { ...patch };
  for (let attempt = 0; attempt < SOFT_FAIL_COLUMNS.length + 1; attempt++) {
    const { data, error } = await supabase
      .from("mod_notes_items")
      .update(working)
      .eq("id", id)
      .select("*")
      .single();
    if (!error) return data as Note;
    let stripped = false;
    for (const col of SOFT_FAIL_COLUMNS) {
      if (col in working && isUnknownColumnError(error, col)) {
        delete working[col];
        stripped = true;
      }
    }
    if (!stripped) throw error;
  }
  throw new Error("Failed to update note");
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
      let title = input.title?.trim() ?? "Untitled";
      if (title === "") title = "Untitled";

      if (input.templateId) {
        const { data: tpl, error: tplErr } = await supabase
          .from("mod_notes_templates")
          .select("content, icon, name")
          .eq("id", input.templateId)
          .single();
        if (tplErr) throw tplErr;
        const row = tpl as {
          content?: Note["content"];
          icon?: string | null;
          name?: string;
        };
        if (row.content) content = row.content;
        if (row.icon) icon = icon ?? row.icon;
        if (!input.title?.trim() && row.name) title = row.name;
      }

      const row: NoteItemInsert & Record<string, unknown> = {
        workspace_id: input.workspaceId,
        folder_id: input.folderId ?? null,
        created_by: user.id,
        title,
        content: (content ?? [
          { type: "p", children: [{ text: "" }] },
        ]) as unknown as Json,
        icon,
        visibility: input.visibility,
        template_id: input.templateId ?? null,
      };
      if (input.status !== undefined) row.status = input.status;
      if (input.priority !== undefined) row.priority = input.priority;
      if (input.dueAt !== undefined) row.due_at = input.dueAt;
      if (input.startAt !== undefined) row.start_at = input.startAt;
      if (input.coverUrl !== undefined) row.cover_url = input.coverUrl;
      if (input.place !== undefined) row.place = input.place;
      if (input.tags !== undefined) row.tags = input.tags;
      if (input.linkUrl !== undefined) row.link_url = input.linkUrl;

      const { data, error } = await supabase
        .from("mod_notes_items")
        .insert(row as NoteItemInsert)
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

export function useUpdateNote() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      title?: string;
      content?: Note["content"];
      icon?: string | null;
      coverUrl?: string | null;
      place?: string | null;
      tags?: string[];
      linkUrl?: string | null;
      lockedBy?: string | null;
      lockedAt?: string | null;
      visibility?: NoteVisibility;
      folderId?: string | null;
      notifyLevel?: NoteNotifyLevel;
      status?: NoteStatus;
      priority?: NotePriority;
      dueAt?: string | null;
      startAt?: string | null;
      appearance?: NoteAppearance;
    }) => {
      const patch: NoteItemUpdate = {};
      if (input.title !== undefined) patch.title = input.title;
      if (input.content !== undefined) {
        patch.content = input.content as unknown as Json;
      }
      if (input.icon !== undefined) patch.icon = input.icon;
      if (input.coverUrl !== undefined) patch.cover_url = input.coverUrl;
      if (input.place !== undefined) patch.place = input.place;
      if (input.tags !== undefined) patch.tags = input.tags;
      if (input.linkUrl !== undefined) patch.link_url = input.linkUrl;
      if (input.lockedBy !== undefined) patch.locked_by = input.lockedBy;
      if (input.lockedAt !== undefined) patch.locked_at = input.lockedAt;
      if (input.visibility !== undefined) patch.visibility = input.visibility;
      if (input.folderId !== undefined) patch.folder_id = input.folderId;
      if (input.notifyLevel !== undefined) {
        patch.notify_level = input.notifyLevel;
      }
      if (input.status !== undefined) patch.status = input.status;
      if (input.priority !== undefined) patch.priority = input.priority;
      if (input.dueAt !== undefined) patch.due_at = input.dueAt;
      if (input.startAt !== undefined) patch.start_at = input.startAt;
      if (input.appearance !== undefined) {
        patch.appearance = input.appearance as unknown as Json;
      }
      return updateNoteRow(supabase, input.id, patch);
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
