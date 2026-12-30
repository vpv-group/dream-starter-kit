"use client";

import { useCallback, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import { isUnsent } from "../unsent";

const threadsKey = ["chat-threads"] as const;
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

/** Messages in a thread (RLS: reachable only via a thread you own). */
export function useThreadMessages(threadId: string) {
  const supabase = useSupabase();

  return useQuery({
    queryKey: messagesKey(threadId),
    enabled: !!threadId,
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

const configKey = ["chat-config"] as const;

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

/** A `fetch` whose response body can be read while it arrives. */
export type StreamingFetch = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal?: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
  body?: { getReader: () => StreamReader } | null;
}>;
interface StreamReader {
  read: () => Promise<{ done: boolean; value?: Uint8Array }>;
}

export interface StreamTurnState {
  /** The message being answered, shown until the saved turn is refetched. */
  pendingText: string | null;
  /** The answer so far. */
  partial: string;
  isStreaming: boolean;
  /** The member is turned away (out of free messages, or a plan is needed). */
  paywall: ChatPaywallNotice | null;
  error: string | null;
}

const IDLE: StreamTurnState = {
  pendingText: null,
  partial: "",
  isStreaming: false,
  paywall: null,
  error: null,
};

/**
 * Send a message and read the answer while it is written (the stream
 * route's `stream: true`). Pass a `fetch` that streams: on native that is
 * `fetch` from "expo/fetch" (React Native's own buffers the whole body, and
 * then the answer simply arrives at once). The turn is saved by the server;
 * when it ends, the thread's messages and the thread list are refetched.
 */
export function useStreamMessage(
  threadId: string,
  options: { apiBaseUrl?: string; fetch?: StreamingFetch } = {},
) {
  const { apiBaseUrl = "" } = options;
  const streamingFetch = options.fetch ?? fetch;
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const [state, setState] = useState<StreamTurnState>(IDLE);
  const busy = useRef(false);

  const send = useCallback(
    async (
      text: string,
    ): Promise<"sent" | "paywall" | "unsent" | "error" | "busy"> => {
      if (busy.current) return "busy";
      busy.current = true;
      setState({ ...IDLE, pendingText: text, isStreaming: true });
      let failure: Partial<StreamTurnState> = {};
      const savedRows = () =>
        queryClient.getQueryData<
          { id: string; role: string; content: string }[]
        >(messagesKey(threadId)) ?? [];
      const knownIds = new Set(savedRows().map((m) => m.id));
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) throw new Error("Not authenticated");
        const res = await streamingFetch(`${apiBaseUrl}/api/mod/chat/stream`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ threadId, text, stream: true }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as {
            error?: string;
            message?: string;
            paywall?: ChatPaywallNotice | null;
          } | null;
          if (res.status === 402 && body?.paywall) {
            failure = { paywall: { ...body.paywall, blocked: true } };
          } else {
            throw new Error(
              body?.message ?? body?.error ?? "Chat request failed",
            );
          }
        } else {
          let full = "";
          const reader = res.body?.getReader();
          if (reader) {
            const decoder = new TextDecoder();
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!value) continue;
              full += decoder.decode(value, { stream: true });
              setState((s) => ({ ...s, partial: full }));
            }
            full += decoder.decode();
          } else {
            full = await res.text();
          }
          if (!full.trim()) throw new Error("No answer came back. Try again.");
        }
      } catch (e) {
        failure = {
          error: e instanceof Error ? e.message : "Something went wrong",
        };
      }
      // The server saved what it could: show the stored turn, then let go of
      // the local copy so nothing shows twice.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: messagesKey(threadId) }),
        queryClient.invalidateQueries({ queryKey: threadsKey }),
        queryClient.invalidateQueries({ queryKey: configKey }),
      ]).catch(() => undefined);
      busy.current = false;
      setState({ ...IDLE, ...failure });
      if (failure.paywall) return "paywall";
      if (!failure.error) return "sent";
      return isUnsent(text, knownIds, savedRows()) ? "unsent" : "error";
    },
    [apiBaseUrl, queryClient, streamingFetch, supabase, threadId],
  );

  const dismiss = useCallback(
    () => setState((s) => ({ ...s, error: null })),
    [],
  );

  return { ...state, send, dismiss };
}
