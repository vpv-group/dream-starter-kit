"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import type { CreateShareLinkInput } from "../validators/share";
import { createShareLinkInputSchema } from "../validators/share";
import { notesKeys } from "./use-workspace";

export interface NotesShareLink {
  id: string;
  note_id: string;
  workspace_id: string;
  created_by: string;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  /** Raw token — only present right after create. */
  token?: string;
  url?: string;
}

export const notesShareKeys = {
  all: [...notesKeys.all, "share"] as const,
  list: (noteId: string | undefined) =>
    [...notesShareKeys.all, noteId] as const,
};

async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function useShareLinks(noteId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesShareKeys.list(noteId),
    enabled: !!user && !!noteId,
    queryFn: async (): Promise<NotesShareLink[]> => {
      if (!noteId) throw new Error("Missing note id");
      const { data, error } = await supabase
        .from("mod_notes_share_links")
        .select(
          "id, note_id, workspace_id, created_by, created_at, expires_at, revoked_at",
        )
        .eq("note_id", noteId)
        .is("revoked_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateShareLink() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (raw: CreateShareLinkInput) => {
      if (!user) throw new Error("Not authenticated");
      const input = createShareLinkInputSchema.parse(raw);
      const token = randomToken();
      const tokenHash = await sha256Hex(token);
      const { data, error } = await supabase
        .from("mod_notes_share_links")
        .insert({
          note_id: input.noteId,
          workspace_id: input.workspaceId,
          token_hash: tokenHash,
          created_by: user.id,
        })
        .select(
          "id, note_id, workspace_id, created_by, created_at, expires_at, revoked_at",
        )
        .single();
      if (error) throw error;
      const url = `${input.origin.replace(/\/$/, "")}/notes/share/${token}`;
      return { ...(data as NotesShareLink), token, url };
    },
    onSuccess: (row) => {
      void qc.invalidateQueries({ queryKey: notesShareKeys.list(row.note_id) });
    },
  });
}

export function useRevokeShareLink() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; noteId: string }) => {
      const { error } = await supabase
        .from("mod_notes_share_links")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({ queryKey: notesShareKeys.list(vars.noteId) });
    },
  });
}
