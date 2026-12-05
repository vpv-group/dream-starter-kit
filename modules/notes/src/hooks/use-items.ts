"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

const itemsKey = ["notes-items"] as const;

export function useItems() {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: itemsKey,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mod_notes_items")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateItem() {
  const supabase = useSupabase();
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (title: string) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("mod_notes_items")
        .insert({ user_id: user.id, title });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: itemsKey }),
  });
}
