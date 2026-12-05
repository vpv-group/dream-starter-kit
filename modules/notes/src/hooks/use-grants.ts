"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import type { GrantRole, NoteGrant } from "../validators/grant";
import { notesKeys } from "./use-workspace";

export const notesGrantKeys = {
  all: [...notesKeys.all, "grants"] as const,
  note: (noteId: string | undefined) =>
    [...notesGrantKeys.all, noteId] as const,
};

export function useNoteGrants(noteId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesGrantKeys.note(noteId),
    enabled: !!user && !!noteId,
    queryFn: async (): Promise<NoteGrant[]> => {
      if (!noteId) throw new Error("Missing note id");
      const { data, error } = await supabase
        .from("mod_notes_grants")
        .select("*")
        .eq("note_id", noteId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as NoteGrant[];
    },
  });
}

export function useInviteNoteGrant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      noteId: string;
      workspaceId: string;
      email: string;
      role?: GrantRole;
    }) => {
      const res = await fetch("/api/mod/notes/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          noteId: input.noteId,
          workspaceId: input.workspaceId,
          email: input.email,
          role: input.role ?? "edit",
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(err?.error ?? "Could not share note");
      }
      const json = (await res.json()) as { grant: NoteGrant };
      return json.grant;
    },
    onSuccess: (row) => {
      void qc.invalidateQueries({ queryKey: notesGrantKeys.note(row.note_id) });
    },
  });
}

export function useRevokeNoteGrant() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; noteId: string }) => {
      const { error } = await supabase
        .from("mod_notes_grants")
        .delete()
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({ queryKey: notesGrantKeys.note(vars.noteId) });
    },
  });
}
