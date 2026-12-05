"use client";

import { useQuery } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import { notesKeys } from "./use-workspace";

export interface NoteAuthor {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
}

export function useNoteAuthors(userIds: string[]) {
  const supabase = useSupabase();
  const { user } = useSession();
  const ids = [...new Set(userIds.filter(Boolean))].sort();

  return useQuery({
    queryKey: [...notesKeys.all, "authors", ids.join(",")],
    enabled: !!user && ids.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<Record<string, NoteAuthor>> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .in("id", ids);
      if (error) throw error;
      const map: Record<string, NoteAuthor> = {};
      for (const row of data ?? []) {
        map[row.id] = row as NoteAuthor;
      }
      return map;
    },
  });
}
