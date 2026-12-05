"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import { notesKeys } from "./use-workspace";

export type NoteActivityKind =
  | "created"
  | "viewed"
  | "edited"
  | "commented"
  | "replied"
  | "reacted"
  | "restored";

export interface NoteActivityRow {
  id: string;
  note_id: string;
  workspace_id: string;
  actor_id: string | null;
  kind: NoteActivityKind;
  created_at: string;
}

export interface NoteReadRow {
  user_id: string;
  note_id: string;
  last_viewed_at: string;
  view_count: number;
  comments_seen_at: string;
}

export const notesAnalyticsKeys = {
  all: [...notesKeys.all, "analytics"] as const,
  note: (noteId: string | undefined) =>
    [...notesAnalyticsKeys.all, noteId] as const,
};

export function useNoteAnalytics(noteId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesAnalyticsKeys.note(noteId),
    enabled: !!user && !!noteId,
    queryFn: async () => {
      if (!noteId) throw new Error("Missing note id");
      const [{ data: activity, error: aErr }, { data: reads, error: rErr }] =
        await Promise.all([
          supabase
            .from("mod_notes_activity")
            .select("id, note_id, workspace_id, actor_id, kind, created_at")
            .eq("note_id", noteId)
            .order("created_at", { ascending: false })
            .limit(100),
          supabase
            .from("mod_notes_note_reads")
            .select(
              "user_id, note_id, last_viewed_at, view_count, comments_seen_at",
            )
            .eq("note_id", noteId),
        ]);
      if (aErr) throw aErr;
      if (rErr) throw rErr;
      const kinds = new Set(["created", "viewed", "edited"]);
      return {
        activity: (activity ?? []).map((row) => ({
          ...row,
          kind: (kinds.has(row.kind) ? row.kind : "edited") as NoteActivityKind,
        })),
        reads: reads as NoteReadRow[],
      };
    },
  });
}

/** Record a page view (increments count + activity row). */
export function useRecordNoteView() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { noteId: string; workspaceId: string }) => {
      if (!user) throw new Error("Not authenticated");
      const now = new Date().toISOString();
      const { data: existing } = await supabase
        .from("mod_notes_note_reads")
        .select("view_count, comments_seen_at")
        .eq("user_id", user.id)
        .eq("note_id", input.noteId)
        .maybeSingle();
      const prev = existing as {
        view_count?: number;
        comments_seen_at?: string;
      } | null;
      const { error: upErr } = await supabase
        .from("mod_notes_note_reads")
        .upsert(
          {
            user_id: user.id,
            note_id: input.noteId,
            last_viewed_at: now,
            view_count: (prev?.view_count ?? 0) + 1,
            comments_seen_at: prev?.comments_seen_at ?? now,
          } as never,
          { onConflict: "user_id,note_id" },
        );
      if (upErr) throw upErr;
      const { error: actErr } = await supabase
        .from("mod_notes_activity")
        .insert({
          note_id: input.noteId,
          workspace_id: input.workspaceId,
          actor_id: user.id,
          kind: "viewed",
        } as never);
      if (actErr) throw actErr;
    },
    onSuccess: (_r, vars) => {
      void qc.invalidateQueries({
        queryKey: notesAnalyticsKeys.note(vars.noteId),
      });
    },
  });
}

/** Append an edited activity (+ optional version snapshot). */
export function useRecordNoteEdit() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      noteId: string;
      workspaceId: string;
      title: string;
      content: unknown;
      icon?: string | null;
      coverUrl?: string | null;
    }) => {
      if (!user) return;
      const { error: actErr } = await supabase
        .from("mod_notes_activity")
        .insert({
          note_id: input.noteId,
          workspace_id: input.workspaceId,
          actor_id: user.id,
          kind: "edited",
        } as never);
      if (actErr) throw actErr;
      const { error: verErr } = await supabase
        .from("mod_notes_versions")
        .insert({
          note_id: input.noteId,
          workspace_id: input.workspaceId,
          title: input.title,
          content: input.content as never,
          icon: input.icon ?? null,
          cover_url: input.coverUrl ?? null,
          created_by: user.id,
        } as never);
      if (verErr) throw verErr;
    },
    onSuccess: (_r, vars) => {
      void qc.invalidateQueries({
        queryKey: notesAnalyticsKeys.note(vars.noteId),
      });
      void qc.invalidateQueries({
        queryKey: [...notesKeys.all, "versions", vars.noteId],
      });
    },
  });
}
