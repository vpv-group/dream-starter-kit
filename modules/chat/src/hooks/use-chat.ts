"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

export const threadsKey = ["chat-threads"] as const;
const messagesKey = (threadId: string) => ["chat-messages", threadId] as const;

/** List the user's chat threads (RLS: own). */
export function useChatThreads() {
  const supabase = useSupabase();
  const { user } = useSession();

  return useQuery({
    queryKey: threadsKey,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mod_chat_threads")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateThread() {
  const supabase = useSupabase();
  const { user } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (title?: string) => {
      if (!user) throw new Error("Not authenticated");
      const { data, error } = await supabase
        .from("mod_chat_threads")
        .insert({ user_id: user.id, title: title ?? "New chat" })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: threadsKey }),
  });
}

export function useDeleteThread() {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("mod_chat_threads")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: threadsKey }),
  });
}

/** The query behind a thread's messages, for `useQuery` and `fetchQuery`. */
export function threadMessagesQuery(
  supabase: ReturnType<typeof useSupabase>,
  threadId: string,
) {
  return queryOptions({
    queryKey: messagesKey(threadId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mod_chat_messages")
        .select("*")
        .eq("thread_id", threadId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data;
    },
  });
}

/** Messages in a thread (RLS: reachable only via a thread you own). */
export function useThreadMessages(threadId: string) {
  const supabase = useSupabase();
  return useQuery({
    ...threadMessagesQuery(supabase, threadId),
    enabled: !!threadId,
  });
}

/**
 * Send a message to the AI route, which persists the user + assistant turns
 * (then we refetch). `apiBaseUrl` is "" on web (same origin) and the API origin
 * on native (EXPO_PUBLIC_API_URL). The route streams; this client awaits the
 * persisted result — swap in @ai-sdk/react useChat for live token streaming.
 */
export function useSendMessage(threadId: string, apiBaseUrl = "") {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (text: string) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");

      const res = await fetch(`${apiBaseUrl}/api/mod/chat/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ threadId, text }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
          message?: string;
          paywall?: { renewsAt?: string | null } | null;
        } | null;
        // A 402 (paywall) carries the staff-written text in `message`, and
        // with Rolling Hours the time the next message frees up.
        const renewsAt = body?.paywall?.renewsAt;
        const renews = renewsAt
          ? ` You can send more messages at ${new Date(
              renewsAt,
            ).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`
          : "";
        throw new Error(
          (body?.message ?? body?.error ?? "Chat request failed") + renews,
        );
      }
      return (await res.json()) as {
        message: { role: string; content: string };
      };
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: messagesKey(threadId) }),
  });
}

/** What the chat tells the app about this member (`GET /config`). */
export interface ChatNativeConfig {
  /** Staff turned voice input on, and the server can transcribe. */
  transcriptionEnabled?: boolean;
  paywall?: ChatPaywallNotice | null;
  welcome?: { title: string; text: string; suggestions: string[] } | null;
}

/** The paywall as the server reports it (a 402, or `GET /config`). */
export interface ChatPaywallNotice {
  blocked: boolean;
  reason: "hard" | "metered" | null;
  remaining: number | null;
  isPremium: boolean;
  periodLabel: string | null;
  renewsAt?: string | null;
  message: string;
  cta: { label: string; url: string };
}

export const configKey = ["chat-config"] as const;

/** The member's paywall status and the empty chat's welcome. */
export function useChatConfig(apiBaseUrl = "") {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: [...configKey, user?.id],
    enabled: !!user,
    queryFn: async (): Promise<ChatNativeConfig> => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");
      const res = await fetch(`${apiBaseUrl}/api/mod/chat/config`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!res.ok) throw new Error("Chat settings could not load");
      return (await res.json()) as ChatNativeConfig;
    },
  });
}
