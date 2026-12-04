"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

const notificationsKey = ["notifications"] as const;

/** Notifications per page (the bell shows the first; the feed loads more). */
export const NOTIFICATIONS_PAGE = 50;

/**
 * The user's in-app notification feed (RLS: own): the newest page only, so
 * reads stay cheap however much history a user has. Served by the
 * (user_id, created_at desc) index.
 */
export function useNotifications() {
  const supabase = useSupabase();
  const { user } = useSession();

  return useQuery({
    queryKey: notificationsKey,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mod_notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(NOTIFICATIONS_PAGE);
      if (error) throw error;
      return data;
    },
  });
}

interface FeedCursor {
  createdAt: string;
  id: string;
}

/**
 * The full feed for the notifications screens, loaded a page at a time
 * (`fetchNextPage`, keyset on `(created_at, id)`, so it stays on the same
 * index however deep the history goes). The bell and widgets keep using
 * `useNotifications` (newest page only).
 */
export function useNotificationFeed() {
  const supabase = useSupabase();
  const { user } = useSession();

  return useInfiniteQuery({
    queryKey: [...notificationsKey, "feed"],
    enabled: !!user,
    initialPageParam: null as FeedCursor | null,
    queryFn: async ({ pageParam }) => {
      let query = supabase
        .from("mod_notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(NOTIFICATIONS_PAGE);
      if (pageParam) {
        query = query.or(
          `created_at.lt.${pageParam.createdAt},and(created_at.eq.${pageParam.createdAt},id.lt.${pageParam.id})`,
        );
      }
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    getNextPageParam: (lastPage): FeedCursor | undefined => {
      const last = lastPage[lastPage.length - 1];
      return lastPage.length < NOTIFICATIONS_PAGE || !last
        ? undefined
        : { createdAt: last.created_at, id: last.id };
    },
    select: (data) => data.pages.flat(),
  });
}

/**
 * Unread total across ALL of the user's notifications (not just the loaded
 * page) — counted in the database from a partial index of unread rows.
 */
export function useUnreadCount(): number {
  const supabase = useSupabase();
  const { user } = useSession();
  const query = useQuery({
    queryKey: [...notificationsKey, "unread-count"],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "mod_notifications_unread_count",
      );
      if (error) throw error;
      return data;
    },
  });
  return query.data ?? 0;
}

/** Mark every unread notification read, in one statement. */
export function useMarkAllNotificationsRead() {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("mod_notifications_mark_all_read");
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: notificationsKey }),
  });
}

export function useMarkNotificationRead() {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("mod_notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: notificationsKey }),
  });
}
