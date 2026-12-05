"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";
import { useCurrentWorkspace } from "@acme/app";

export type NotesSharingMode = "individual" | "workspace" | "companies";

export interface NotesWorkspace {
  id: string;
  kind: "personal" | "site" | "company";
  owner_id: string | null;
  org_id: string | null;
  name: string;
  archived_at: string | null;
  created_at: string;
}

export interface NotesSite {
  mode: NotesSharingMode;
  locked_mode: NotesSharingMode | null;
  locked_by: string | null;
}

export const notesKeys = {
  all: ["mod-notes"] as const,
  site: () => [...notesKeys.all, "site"] as const,
  workspace: (userId: string | undefined, orgId: string | null) =>
    [...notesKeys.all, "workspace", userId, orgId] as const,
};

export function useNotesSite() {
  const supabase = useSupabase();
  return useQuery({
    queryKey: notesKeys.site(),
    queryFn: async (): Promise<NotesSite> => {
      const { data, error } = await supabase
        .from("mod_notes_site")
        .select("mode, locked_mode, locked_by")
        .maybeSingle();
      if (error) throw error;
      return {
        mode: (data?.mode ?? "individual") as NotesSharingMode,
        locked_mode: (data?.locked_mode ?? null) as NotesSharingMode | null,
        locked_by: data?.locked_by ?? null,
      };
    },
  });
}

export function useSetNotesSharingMode() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (mode: NotesSharingMode) => {
      const { error } = await supabase.rpc("mod_notes_set_mode", {
        _mode: mode,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: notesKeys.all }),
  });
}

/**
 * The caller's notes workspace for the effective mode (created on first use).
 * In Companies mode, uses the kit current workspace org when set.
 */
export function useNotesWorkspace(orgId: string | null = null, enabled = true) {
  const supabase = useSupabase();
  const { user } = useSession();
  const view = useCurrentWorkspace();
  const resolvedOrg = orgId ?? view.orgId;

  return useQuery({
    queryKey: notesKeys.workspace(user?.id, resolvedOrg),
    enabled: !!user && enabled,
    queryFn: async (): Promise<NotesWorkspace | null> => {
      const { data, error } = await supabase.rpc("mod_notes_ensure_workspace", {
        _org: resolvedOrg ?? undefined,
      });
      if (error) throw error;
      const row = data as Partial<NotesWorkspace> | null;
      return row?.id ? (row as NotesWorkspace) : null;
    },
  });
}
