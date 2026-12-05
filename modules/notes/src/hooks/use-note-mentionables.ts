"use client";

import { useQuery } from "@tanstack/react-query";

import { useSession } from "@acme/api";

import { notesKeys } from "./use-workspace";

export interface NoteMentionablePerson {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  email: string | null;
  kind?: "staff" | "partner" | "member";
}

export function useNoteMentionables(noteId: string | undefined) {
  const { user } = useSession();
  return useQuery({
    queryKey: [...notesKeys.all, "mentionables", noteId],
    enabled: !!user && !!noteId,
    staleTime: 60_000,
    queryFn: async (): Promise<NoteMentionablePerson[]> => {
      if (!noteId) return [];
      const res = await fetch(
        `/api/mod/notes/mentionables?noteId=${encodeURIComponent(noteId)}`,
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(err?.error ?? "Could not load mentionables");
      }
      const json = (await res.json()) as { people: NoteMentionablePerson[] };
      return json.people ?? [];
    },
  });
}
