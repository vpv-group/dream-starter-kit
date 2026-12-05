"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import type { Comment, Discussion } from "../validators/comment";
import { notesKeys } from "./use-workspace";

export const notesCommentKeys = {
  all: [...notesKeys.all, "comments"] as const,
  note: (noteId: string | undefined) =>
    [...notesCommentKeys.all, noteId] as const,
};

export function useNoteDiscussions(noteId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesCommentKeys.note(noteId),
    enabled: !!user && !!noteId,
    queryFn: async (): Promise<{
      discussions: Discussion[];
      comments: Comment[];
    }> => {
      if (!noteId) throw new Error("Missing note id");
      const { data: discussions, error: dErr } = await supabase
        .from("mod_notes_discussions")
        .select("*")
        .eq("note_id", noteId)
        .order("created_at", { ascending: true });
      if (dErr) throw dErr;
      const { data: comments, error: cErr } = await supabase
        .from("mod_notes_comments")
        .select("*")
        .eq("note_id", noteId)
        .order("created_at", { ascending: true });
      if (cErr) throw cErr;
      return {
        discussions,
        comments: comments as unknown as Comment[],
      };
    },
  });
}

export function useCreateNoteComment() {
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      noteId: string;
      workspaceId: string;
      body: string;
      parentId?: string | null;
      discussionId?: string;
      contentRich?: unknown;
      mentionedUserIds?: string[];
      documentContent?: string;
    }) => {
      if (!user) throw new Error("Not authenticated");
      const body = input.body.trim();
      if (!body) throw new Error("Comment is empty");
      const contentRich = input.contentRich ?? [
        { type: "p", children: [{ text: body }] },
      ];
      const res = await fetch("/api/mod/notes/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          noteId: input.noteId,
          workspaceId: input.workspaceId,
          body,
          parentId: input.parentId ?? null,
          discussionId: input.discussionId,
          contentRich,
          documentContent: input.documentContent,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(err?.error ?? "Could not post comment");
      }
      const json = (await res.json()) as { comment: Comment };
      return json.comment;
    },
    onSuccess: (_row, vars) => {
      void qc.invalidateQueries({
        queryKey: notesCommentKeys.note(vars.noteId),
      });
    },
  });
}

export function useResolveDiscussion() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      discussionId: string;
      noteId: string;
      resolved?: boolean;
    }) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("mod_notes_discussions")
        .update({ is_resolved: input.resolved ?? true })
        .eq("id", input.discussionId);
      if (error) throw error;
    },
    onSuccess: (_r, vars) => {
      void qc.invalidateQueries({
        queryKey: notesCommentKeys.note(vars.noteId),
      });
    },
  });
}

export function useUpdateNoteComment() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      commentId: string;
      noteId: string;
      body: string;
    }) => {
      if (!user) throw new Error("Not authenticated");
      const body = input.body.trim();
      if (!body) throw new Error("Comment is empty");
      const { error } = await supabase
        .from("mod_notes_comments")
        .update({
          body,
          content_rich: [{ type: "p", children: [{ text: body }] }],
        } as never)
        .eq("id", input.commentId)
        .eq("created_by", user.id);
      if (error) throw error;
    },
    onSuccess: (_r, vars) => {
      void qc.invalidateQueries({
        queryKey: notesCommentKeys.note(vars.noteId),
      });
    },
  });
}

export function useDeleteNoteComment() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { commentId: string; noteId: string }) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("mod_notes_comments")
        .delete()
        .eq("id", input.commentId)
        .eq("created_by", user.id);
      if (error) throw error;
    },
    onSuccess: (_r, vars) => {
      void qc.invalidateQueries({
        queryKey: notesCommentKeys.note(vars.noteId),
      });
    },
  });
}
