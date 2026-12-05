"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import type { Comment } from "../validators/comment";
import { notesCommentKeys } from "./use-comments";

export function useToggleCommentReaction() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      commentId: string;
      noteId: string;
      emoji: string;
    }) => {
      if (!user) throw new Error("Not authenticated");
      const { data, error } = await supabase
        .from("mod_notes_comments")
        .select("reactions")
        .eq("id", input.commentId)
        .single();
      if (error) throw error;
      const reactions = {
        ...((data as { reactions?: Record<string, string[]> }).reactions ?? {}),
      };
      const users = new Set(reactions[input.emoji] ?? []);
      if (users.has(user.id)) users.delete(user.id);
      else users.add(user.id);
      reactions[input.emoji] = [...users];
      const { error: upErr } = await supabase
        .from("mod_notes_comments")
        .update({ reactions } as never)
        .eq("id", input.commentId);
      if (upErr) throw upErr;
    },
    onSuccess: (_r, vars) => {
      void qc.invalidateQueries({
        queryKey: notesCommentKeys.note(vars.noteId),
      });
    },
  });
}

export function useMarkCommentsSeen() {
  const supabase = useSupabase();
  const { user } = useSession();
  return useMutation({
    mutationFn: async (noteId: string) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase.from("mod_notes_note_reads").upsert(
        {
          user_id: user.id,
          note_id: noteId,
          comments_seen_at: new Date().toISOString(),
        } as never,
        { onConflict: "user_id,note_id" },
      );
      if (error) throw error;
    },
  });
}

export function useCommentsSeenAt(noteId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return {
    async fetch(): Promise<string | null> {
      if (!user || !noteId) return null;
      const { data } = await supabase
        .from("mod_notes_note_reads")
        .select("comments_seen_at")
        .eq("user_id", user.id)
        .eq("note_id", noteId)
        .maybeSingle();
      return (
        (data as { comments_seen_at?: string } | null)?.comments_seen_at ?? null
      );
    },
  };
}

export type { Comment };
